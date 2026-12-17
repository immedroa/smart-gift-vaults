# Smart Gift Vaults — System Architecture

> **Hackathon:** Stellar Hacks: Full Orbit  
> **Target Network:** Stellar Testnet — Protocol 30 ("Bell")  
> **Smart Contract:** `contracts/gift-vault` (Rust / `soroban-sdk = "30.0.0"`)  
> **Web Stack:** Next.js 16 (App Router) + TypeScript + `@stellar/stellar-sdk@17.4.0` + Supabase + Gemini

---

## 1. Product Vision & Positioning

**Smart Gift Vaults** is a platform for **programmable gift vaults and AI-controlled spending budgets** on Stellar Soroban.

While the underlying architecture is general-purpose (birthdays, anniversaries, travel allowances, and delegated AI budgets), the flagship live experience is a **Couples' Advent Calendar**:

1. **The Giver (`owner`)** deposits XLM into an isolated Soroban vault and locks immutable rules: a **daily spending cap**, a **start timestamp (`start_timestamp`)**, **duration** (`1–32` days), and a **merchant whitelist**.
2. **The Recipient** opens the web calendar and unlocks the currently available day slot.
3. **The AI Curator (`agent`)** reads recipient preferences, negotiates a surprise with a merchant over **HTTP 402** (receiving a unique 32-byte `request_id`), and submits `unlock_day_and_pay` on Soroban.
4. **Soroban acts as the unyielding enforcer:** if the agent attempts to overspend, unlock a future day, double-claim a day, reuse a `request_id`, or pay an unapproved merchant, simulation/execution reverts before a single stroop moves.

---

## 2. End-to-End Architecture

```text
[Giver (Owner)] ──(Stellar Wallets Kit)──▶ [Next.js Frontend] ──▶ [Soroban Vault Contract]
                                                    │                        ▲
[Recipient / Judge] ───(Open Day / Demo)────────────┤                        │
                                                    ▼                        │
                                           [AI Agent (Gemini)]               │ (Enforces agent,
                                                    │                        │  24h window,
                                         (1. Request resource)               │  u32 bitmask,
                                                    ▼                        │  daily cap,
                                       [HTTP 402 Merchant APIs]              │  whitelist &
                                        (2. Returns 402 +                    │  request_id)
                                            request_id + TTL)                │
                                                    │                        │
                                         (3. unlock_day_and_pay) ────────────┘
                                                    │
                                         (4. Verify tx via RPC getTransaction
                                             & burn request_id atomically)
                                                    ▼
                                      [Deliver Surprise + getEvents Sync]
                                                    │
                                                    ▼
                                          [Supabase PostgreSQL]
```

---

## 3. Why a Custom HTTP 402 Adapter (`x402-soroban-vault`)

The standard Stellar x402 facilitator validates direct `transfer` invocations. In Smart Gift Vaults, funds are **held inside the vault contract** and released exclusively through `unlock_day_and_pay`, which enforces time locks, daily caps, bitmask uniqueness, and merchant whitelists atomically before calling the XLM SAC `transfer`.

Our HTTP 402 adapter (`POST /api/merchants/[slug]`) implements a two-step verifiable flow:
1. **Challenge (no payment headers):** Generates a 32-byte hex `request_id` with a 10-minute TTL, stores it as `pending`, and returns `HTTP 402 Payment Required` with both a standard `PAYMENT-REQUIRED` header (base64-encoded JSON) and JSON body `{ protocol: "x402-soroban-vault", network: "stellar:testnet", contractId, asset, merchantAddress, amountStroops, requestId, expiresAt, vaultId, dayIndex }`.
2. **Verification & Fulfillment (`X-Payment-Tx-Hash` + `X-Request-Id`):**
   - Checks that `request_id` exists, has not expired, and is still `pending` (returns `409 Conflict` on replay).
   - Queries `server.getTransaction(txHash)` on Stellar Testnet RPC and verifies:
     1. Transaction status is `SUCCESS`.
     2. A `DayUnlocked` event was emitted by our exact `GIFT_VAULT_CONTRACT_ID`.
     3. Event fields match `vault_id`, `day_index`, `token === XLM_SAC_ID`, `merchant`, `amount`, and `request_id`, and `getVaultOnChain(vaultId).token === XLM_SAC_ID`.
   - Atomically marks `request_id` as `consumed` in Supabase (or in-memory store) and delivers the surprise payload with a standard `PAYMENT-RESPONSE` header.

---

## 4. Layer Breakdown

### Layer 1: Soroban Smart Contract (`contracts/gift-vault`)
- **Storage & TTL:** Uses `env.storage().persistent()` for `DataKey::Vault(u64)` and `DataKey::UsedRequest(u64, BytesN<32>)`, extending both instance and persistent TTLs (`30d` threshold / `120d` bump-to, exceeding `MAX_DAYS = 32`) strictly on state-mutating write paths (read-only getters `get_vault` and `is_day_claimed` perform zero TTL writes).
- **Time Enforcement:** Uses `env.ledger().timestamp()` (`SECONDS_PER_DAY = 86_400`) with checked subtraction.
- **Bitmask & Bounds:** `u32` `claimed_mask` with `1 <= total_days <= 32`, `MAX_WHITELIST_LEN = 32`, and explicit `checked_add`/`checked_sub` returning `VaultError::ArithmeticOverflow` / `InsufficientBalance`.
- **Checks-Effects-Interactions (CEI):** Updates `remaining_balance`, `claimed_mask`, and `UsedRequest` before invoking `token::Client::new(&env, &vault.token).transfer(...)`.
- **Events:** `DayUnlocked` includes `token: Address` alongside `vault_id`, `day_index`, `merchant`, `amount`, `request_id`, and `remaining_balance`; `update_whitelist` emits `WhitelistUpdated`.
- **Multi-Tenant Ownership vs. OpenZeppelin Singleton Modules:** Because `gift-vault` is a multi-tenant vault registry where each `vault_id` has its own independent `owner`, `agent`, `paused` flag, and `whitelist`, OpenZeppelin's singleton `Ownable` / `Pausable` contract mixins do not fit per-vault isolation; instead, each entry point enforces `require_auth()` against the stored per-vault authority.
- **No Backdoors:** Zero `demo_mode` or admin bypasses.

#### `VaultError` Codes
| Code | Name | Meaning |
| :--- | :--- | :--- |
| `#1` | `VaultNotFound` | Vault ID does not exist |
| `#2` | `VaultPaused` | Owner paused the vault |
| `#3` | `InvalidConfig` | Invalid deposit, limit, days, or empty whitelist |
| `#4` | `InvalidDayIndex` | `day_index >= total_days` |
| `#5` | `DayLocked` | Ledger timestamp has not reached `start_timestamp + day_index * 86_400` |
| `#6` | `DayAlreadyClaimed` | `(claimed_mask & (1 << day_index)) != 0` |
| `#7` | `InvalidAmount` | `amount <= 0` |
| `#8` | `ExceedsDailyLimit` | `amount > vault.daily_limit` |
| `#9` | `InsufficientBalance` | `amount > vault.remaining_balance` |
| `#10` | `MerchantNotWhitelisted` | Merchant address is not in `vault.whitelist` |
| `#11` | `RequestAlreadyUsed` | `UsedRequest(vault_id, request_id)` already exists |
| `#12` | `ArithmeticOverflow` | Checked counter arithmetic overflow |

### Layer 2: Typed Soroban Client (`apps/web/src/lib/stellar/`)
- Built on `@stellar/stellar-sdk@17.4.0` (`rpc.Server`).
- `unlockDayAndPayOnChain` **always calls `simulateTransaction` first** and maps `Error(Contract, #N)` to structured `VaultError` responses without spending fees on rejected attempts.
- `getVaultEventsOnChain` uses standard RPC `server.getEvents(...)` with cursor/ledger pagination (never beta `queryEvents`).

### Layer 3: Off-Chain Persistence (`supabase/schema.sql` & `apps/web/src/lib/store/`)
- 4 PostgreSQL tables (`vaults_metadata`, `payment_requests`, `unlocked_days`, `audit_logs`) with RLS enabled and atomic conditional `UPDATE` for `payment_requests` anti-replay.
- Clean in-memory fallback when `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are omitted locally.

### Layer 4: Editorial Web App (`apps/web/src/app/`)
- **Landing (`/`):** 1-click Demo Vault creation on Testnet + wallet-based creation CTA.
- **Creator (`/create`):** Full configuration + Stellar Wallets Kit (`prepare-create` -> wallet signature -> `submit-create`).
- **Vault Dashboard + On-Chain Inspector (`/vault/[id]`):** Interactive calendar grid, live 4-step settlement stepper, owner controls (`set_paused`, `withdraw_remaining`), 5 live Soroban attack simulations, audit log, and `getEvents` RPC sync.
