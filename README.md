# Smart Gift Vaults

**Programmable gift vaults and AI-controlled spending budgets on Stellar Soroban (Protocol 30 "Bell").**

Built for **Stellar Hacks: Full Orbit**, Smart Gift Vaults lets a giver lock XLM in an isolated Soroban smart contract with immutable rules—daily spending cap, 24-hour time locks, a merchant whitelist, and per-request anti-replay—while an AI curator negotiates real surprises over **HTTP 402**.

---

## Live Demo & 60-Second Judge Quickstart

> **Live Vercel App:** https://smart-gift-vaults.vercel.app/

1. **Launch a fresh Testnet vault (1 click):** Open [https://smart-gift-vaults.vercel.app/](https://smart-gift-vaults.vercel.app/), pick a market profile (**Gift Vault**, **Team Stipend**, or **AI Agent Budget**), and click **"Try Demo Mode (Judges — 1-Click on Testnet)"**. A server-side sponsor deploys a live 480 XLM vault on Stellar Testnet (12 days × 40 XLM daily limit, `100 bps` / 1.00% protocol fee, with Days 1–3 unlocked and Days 4–12 time-locked) and redirects you to `/vault/[id]`.
2. **Unlock a day via AI Agent + HTTP 402 + Fee Split:** On any **Available** day card, click the profile CTA (**Open Surprise with AI Agent** / **Claim Perk with AI Agent** / **Execute AI Agent Payment**). Watch the live 4-step pipeline (`AI Agent selects` → `HTTP 402 + request_id` → `Soroban settles XLM` → `RPC verification & delivery`), inspect the atomic split (`gross → merchant + treasury`), and view the transaction on Stellar.expert.
3. **Attack the vault in the On-Chain Inspector:** In the right-hand **On-Chain Inspector**, trigger all 6 live Soroban policy checks against Testnet:
   - **Open future day** → `Error(Contract, #5) DayLocked`
   - **Exceed daily limit (200 XLM)** → `Error(Contract, #8) ExceedsDailyLimit`
   - **Unapproved merchant** → `Error(Contract, #10) MerchantNotWhitelisted`
   - **Re-claim opened day** → `Error(Contract, #6) DayAlreadyClaimed`
   - **Replay attack (`request_id`)** → `HTTP 409 RequestAlreadyUsed` + Soroban `#11 RequestAlreadyUsed`
   - **Exceed protocol fee cap (501 bps)** → `Error(Contract, #13) InvalidFeeBps`
   - Click **"Sync RPC (getEvents)"** to query live `DayUnlocked` events using TOID cursor pagination (handling Soroban RPC's 10,000-ledger per-call scan cap) and compute **Gross Volume**, **Merchant Payouts**, and **Protocol Revenue** directly from on-chain events.

---

## Live Stellar Testnet References (Verifiable On-Chain)

| Resource | Value / Explorer Link |
| :--- | :--- |
| **Network** | Stellar Testnet (Protocol 30 "Bell") |
| **`gift-vault` v2 Contract ID** | `CBSGBXOPJXOIGUFCVPWW6GWAZ3H2XMEBHGH5RMGUUNNM47L4Y7RLJFUP` ([Stellar.expert](https://stellar.expert/explorer/testnet/contract/CBSGBXOPJXOIGUFCVPWW6GWAZ3H2XMEBHGH5RMGUUNNM47L4Y7RLJFUP)) |
| **Contract Deploy Tx** | [`8ab5798078cc0e5c5f1dab6133e3decd921d88d4078f61575224553e20d1bb13`](https://stellar.expert/explorer/testnet/tx/8ab5798078cc0e5c5f1dab6133e3decd921d88d4078f61575224553e20d1bb13) |
| **Live Day Unlock + Fee Split Tx (HTTP 402)** | [`b2ed3bf7e513335e456d0623e822a31f5ae13789214e44ed0960165f24cf6d6c`](https://stellar.expert/explorer/testnet/tx/b2ed3bf7e513335e456d0623e822a31f5ae13789214e44ed0960165f24cf6d6c) (`28 XLM -> 27.72 merchant + 0.28 treasury`) |
| **Protocol Treasury** | [`GCNKG3TOB4VJZ3JASTENQIPO4NPTCLAYVORQHW4AUFFCL3LFLGIBQTAC`](https://stellar.expert/explorer/testnet/account/GCNKG3TOB4VJZ3JASTENQIPO4NPTCLAYVORQHW4AUFFCL3LFLGIBQTAC) (`fee_bps = 100`, hardcoded `MAX_FEE_BPS = 500`) |
| **Native XLM SAC ID** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| **Circle Testnet USDC SAC ID** | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |

---

## Architecture & HTTP 402 Adapter Flow

```text
[Owner Wallet] ──(create_vault)──────────────────────▶ [Soroban GiftVault Contract]
                                                                    ▲
[Recipient] ──▶ [Next.js UI] ──▶ [AI Curator (Gemini)]              │
                                         │                          │
                          (1) POST /api/merchants/[slug]            │
                                         ▼                          │
                          [HTTP 402 Challenge + request_id]         │
                                         │                          │
                          (2) simulateTransaction + sendTransaction │
                              unlock_day_and_pay(vault, day, ...) ──┘
                                         │
                          (3) Retry with X-Payment-Tx-Hash & X-Request-Id
                                         ▼
                          [RPC getTransaction Verification]
                                         │
                          (4) Atomic request_id burn + Surprise Delivery
```

### Why a Custom HTTP 402 Adapter?
The standard Stellar x402 facilitator only validates direct `token.transfer` calls. Smart Gift Vaults requires funds to remain escrowed inside the Soroban vault so the contract can enforce daily caps, 24-hour time locks, bitmask uniqueness, and merchant whitelists **before** transferring XLM SAC funds. Our adapter (`POST /api/merchants/[slug]`) verifies the resulting `DayUnlocked` event directly against Stellar Testnet RPC (`server.getTransaction`) and atomically burns the `request_id` to prevent replay attacks.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full technical details.

---

## Market Fit, Business Model & Why Stellar

**Same Soroban Contract, Three Markets:**
- **Gift Vault (B2C Programmable Gifting):** Advent calendars, birthdays, and travel allowances with 24h time-locks, daily caps, and AI-curated experiences.
- **Team Stipend (B2B Corporate Perks):** Policy-enforced daily remote perks (coffee, meals, AI compute) with instant owner pause (`set_paused`) and clawback (`withdraw_remaining`).
- **AI Agent Budget (HTTP 402 Compute & DePIN):** Autonomous agent procurement of LLM tokens and DePIN eSIM/storage passes with strict on-chain blast-radius limits.

**On-Chain Revenue Model & Stellar Advantage:**
- **Atomic 1% Merchant Discount Rate:** `unlock_day_and_pay` atomically splits every settlement on-chain (`fee_bps = 100` default, hardcoded `MAX_FEE_BPS = 500` / 5.00% ceiling) between the merchant and the protocol treasury (`GCNKG3...BQTAC`), emitting `gross_amount`, `merchant_amount`, and `fee_amount` in `DayUnlocked`.
- **Multi-Asset SAC Support:** Supports both native **XLM SAC** and **Circle Testnet USDC SAC** today (with Horizon Testnet trustline verification when creating USDC vaults).
- **Why Stellar:** ~5-second finality and sub-cent transaction fees make `$1–$10` HTTP 402 micro-payments and atomic revenue splits economically viable without L2 bridges.

---

## What's Real On-Chain vs. Simulated

| Layer | Status | Details |
| :--- | :--- | :--- |
| **Vault Escrow, Time-Locks, Caps, Whitelist, Fee Split, Anti-Replay** | **Real On-Chain (Stellar Testnet)** | Enforced by `contracts/gift-vault` v2 on Protocol 30 ("Bell") using `token::Client::transfer` for both XLM SAC and USDC SAC, splitting `merchant_amount` and `fee_amount` atomically. |
| **Wallet Signing & Owner Controls** | **Real On-Chain (Stellar Wallets Kit)** | `/create` and owner actions (`set_paused`, `withdraw_remaining`) build unsigned Soroban transactions signed in the user's browser wallet. |
| **RPC Verification & Event Sync** | **Real On-Chain (Soroban RPC)** | `server.getTransaction` verifies `DayUnlocked` split fields (`token === vault.token`, `gross_amount`, `merchant_amount`, `fee_amount`, `treasury`), and `server.getEvents` paginates with TOID cursors across Soroban RPC's 10,000-ledger per-call window. |
| **Merchants (`POST /api/merchants/[slug]`)** | **Simulated HTTP 402 Merchants** | All 6 curatable merchants (`poem`, `ai-credits`, `depin-data`, `coffee`, `dessert`, `streaming`) + 2 test merchants (`luxury`, `shady`) are simulated API endpoints issuing deterministic voucher codes (and Gemini letters for `poem`). On Testnet, `coffee`/`depin-data`/`dessert` share `MERCHANT_COFFEE_PUBLIC_KEY` and `poem`/`ai-credits`/`streaming` share `MERCHANT_POEM_PUBLIC_KEY` as their settlement addresses. |
| **AI Curator (`GEMINI_API_KEY`)** | **Live LLM with Deterministic Fallback** | Uses Gemini (`gemini-3.5-flash-lite` by default) when `GEMINI_API_KEY` is configured; if omitted, falls back cleanly to a deterministic curator and poem generator. |

---

## Security & Trust Model

- **Owner:** Deposits funds and defines immutable rules (`daily_limit`, `start_timestamp`, `total_days`, `whitelist`, `agent`). Can pause/resume (`set_paused`) or withdraw remaining funds (`withdraw_remaining`) at any time.
- **AI Agent:** Authorized only to propose `(merchant, amount, request_id)` via `unlock_day_and_pay`. Cannot withdraw to arbitrary addresses, bypass daily caps, or unlock future days.
- **Soroban Contract (`contracts/gift-vault`):**
  - Isolated per-vault accounting (`remaining_balance` in stroops).
  - Checks-Effects-Interactions (CEI) pattern before every XLM SAC `transfer`.
  - `u32` `claimed_mask` (supports `1..=32` days, one unlock per 24h window).
  - `env.storage().persistent()` with `extend_ttl` on both instance and persistent keys (`Vault`, `UsedRequest`).
  - **Zero backdoors:** No `demo_mode` or privileged bypasses in contract code.

---

## Local Setup & Verification

### Prerequisites
- **Node.js 22+** (required by `@stellar/stellar-sdk@17.4.0`)
- **Rust** with target `wasm32v1-none` (`rustup target add wasm32v1-none`)
- **Stellar CLI v30.0.0+** (`stellar contract build`)

### 1. Soroban Contract (Rust)
```bash
# Run all 18 unit tests (includes v2 fee split, 0 bps, InvalidFeeBps #13, and rounding invariants)
cargo test

# Build optimized WASM (target wasm32v1-none)
stellar contract build
```

### 2. Database (Supabase — Optional for Local, Recommended for Production)
Run [`supabase/schema.sql`](./supabase/schema.sql) (and optionally [`supabase/migrations/20261217_v2_protocol_revenue.sql`](./supabase/migrations/20261217_v2_protocol_revenue.sql)) in the Supabase SQL Editor. When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are omitted locally, `apps/web` automatically uses a clean in-memory store fallback.

### 3. Web Application (`apps/web`)
```bash
cd apps/web
cp .env.example .env.local
# .env.example ships with v2 Testnet contract, treasury, fee, and XLM/USDC SAC defaults.
# Fill in your Testnet sponsor/agent/merchant keys (or run: npx tsx scripts/deploy-testnet.ts)
# Note: GEMINI_API_KEY is optional; omitting it uses the deterministic fallback.
npm install
npm run dev
```

### 4. End-to-End Live Testnet Suite (6 Scenarios)
With `npm run dev` running in `apps/web`:
```bash
cd apps/web
npx tsx scripts/e2e-testnet.ts
```
Verifies all 6 live Testnet scenarios: v2 `create_vault` (`480 XLM`, `100 bps`), Day 0 HTTP 402 split (`28 -> 27.72 + 0.28`) + TOID-paginated `getEvents` aggregates, `DayLocked (#5)`, `DayAlreadyClaimed (#6)`, `ExceedsDailyLimit (#8)` + `MerchantNotWhitelisted (#10)` + `409 RequestAlreadyUsed`, and Attack #6 `InvalidFeeBps (#13)`.
