# Smart Gift Vaults

**Programmable gift vaults and AI-controlled spending budgets on Stellar Soroban (Protocol 30 "Bell").**

Built for **Stellar Hacks: Full Orbit**, Smart Gift Vaults lets a giver lock XLM in an isolated Soroban smart contract with immutable rules—daily spending cap, 24-hour time locks, a merchant whitelist, and per-request anti-replay—while an AI curator negotiates real surprises over **HTTP 402**.

---

## Live Demo & 60-Second Judge Quickstart

> **Live Vercel App:** https://smart-gift-vaults.vercel.app/

1. **Launch a fresh Testnet vault (1 click):** Open [https://smart-gift-vaults.vercel.app/](https://smart-gift-vaults.vercel.app/) and click **"Try Demo Mode (Judges — 1-Click on Testnet)"**. A server-side sponsor deploys a live 480 XLM vault on Stellar Testnet (12 days × 40 XLM daily limit, with Days 1–3 unlocked and Days 4–12 time-locked) and redirects you to `/vault/[id]`.
2. **Unlock a day via AI Agent + HTTP 402:** On any **Available** day card, click **"Open Surprise with AI Agent"**. Watch the live 4-step pipeline (`AI Agent selects` → `HTTP 402 + request_id` → `Soroban settles XLM` → `RPC verification & delivery`) and inspect the resulting transaction on Stellar.expert.
3. **Attack the vault in the On-Chain Inspector:** In the right-hand **On-Chain Inspector**, trigger all 5 live Soroban policy checks against Testnet:
   - **Open future day** → `Error(Contract, #5) DayLocked`
   - **Exceed daily limit (200 XLM)** → `Error(Contract, #8) ExceedsDailyLimit`
   - **Unapproved merchant** → `Error(Contract, #10) MerchantNotWhitelisted`
   - **Re-claim opened day** → `Error(Contract, #6) DayAlreadyClaimed`
   - **Replay attack (`request_id`)** → `HTTP 409 RequestAlreadyUsed` + Soroban `#11 RequestAlreadyUsed`
   - Click **"Sync RPC (getEvents)"** to query live `DayUnlocked` events directly from Stellar Testnet RPC.

---

## Live Stellar Testnet References (Verifiable On-Chain)

| Resource | Value / Explorer Link |
| :--- | :--- |
| **Network** | Stellar Testnet (Protocol 30 "Bell") |
| **`gift-vault` Contract ID** | `CDPXE6LKZ3OFPY5DLX3COKT4LW4GJM6ZCJJPPJZQLOF4TM6FGAFUE5TT` ([Stellar.expert](https://stellar.expert/explorer/testnet/contract/CDPXE6LKZ3OFPY5DLX3COKT4LW4GJM6ZCJJPPJZQLOF4TM6FGAFUE5TT)) |
| **Contract Deploy Tx** | [`b11eb211b606501173d3e6ed942b9973e5742c5493595f418b4b02867fdad640`](https://stellar.expert/explorer/testnet/tx/b11eb211b606501173d3e6ed942b9973e5742c5493595f418b4b02867fdad640) |
| **Native XLM SAC ID** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| **Live Day 0 Unlock Tx (HTTP 402)** | [`111a74b459321608e58c4c2de1cca855275cbb4c7f606c92c2e2ac54a9e33155`](https://stellar.expert/explorer/testnet/tx/111a74b459321608e58c4c2de1cca855275cbb4c7f606c92c2e2ac54a9e33155) (Ledger 6303448, Vault #1, 28 XLM) |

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

## What's Real On-Chain vs. Simulated

| Layer | Status | Details |
| :--- | :--- | :--- |
| **Vault Escrow, Time-Locks, Caps, Whitelist, Anti-Replay** | **Real On-Chain (Stellar Testnet)** | Enforced by `contracts/gift-vault` on Protocol 30 ("Bell") using the native XLM SAC (`token::Client::transfer`). |
| **Wallet Signing & Owner Controls** | **Real On-Chain (Stellar Wallets Kit)** | `/create` and owner actions (`set_paused`, `withdraw_remaining`) build unsigned Soroban transactions signed in the user's browser wallet. |
| **RPC Verification & Event Sync** | **Real On-Chain (Soroban RPC)** | `server.getTransaction` verifies `DayUnlocked` events (including `token === XLM_SAC_ID`), and `server.getEvents` indexes live vault events. |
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
# Run all 14 unit tests
cargo test

# Build optimized WASM (target wasm32v1-none)
stellar contract build
```

### 2. Database (Supabase — Optional for Local, Recommended for Production)
Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor. When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are omitted locally, `apps/web` automatically uses a clean in-memory store fallback.

### 3. Web Application (`apps/web`)
```bash
cd apps/web
cp .env.example .env.local
# Fill in Testnet keys / contract ID (or run: npx tsx scripts/deploy-testnet.ts)
# Note: GEMINI_API_KEY is optional; omitting it uses the deterministic fallback.
npm install
npm run dev
```

### 4. End-to-End Live Testnet Suite
With `npm run dev` running in `apps/web`:
```bash
cd apps/web
npx tsx scripts/e2e-testnet.ts
```
