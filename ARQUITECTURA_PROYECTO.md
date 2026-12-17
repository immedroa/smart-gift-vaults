# Arquitectura y Plan Maestro (v3.0 — Congelada): Smart Gift Vaults

> **Hackatón:** Stellar Hacks: Full Orbit (2026 Year in Review)
>
> **Fecha límite:** 29 de diciembre de 2026 — 15:00 (UTC-5)
>
> **Red objetivo:** Stellar Testnet — Protocolo 30 ("Bell")
>
> **Estado:** Auditada con Stellar Raven MCP y lista para implementación en Antigravity.

## 1. Visión del Producto y Posicionamiento

### El Concepto
**Smart Gift Vaults** es una plataforma de **bóvedas de regalo y presupuestos programables controlados por agentes de IA** sobre Stellar Soroban.

Para maximizar el puntaje en *Market fit* (25 pts) y evitar que se perciba como una app estacional, la arquitectura es genérica (cuentas regresivas de cumpleaños, aniversarios, mesadas o presupuestos delegados) y presenta como primer producto estrella en vivo un **Calendario de Adviento para Parejas**:

1. **Quien regala (`owner`)** deposita XLM en una bóveda Soroban y fija reglas inmutables: **límite por ventana diaria**, **fecha de inicio (`start_timestamp`)**, **cantidad de días** (1–32) y **lista blanca de comercios autorizados**.
2. **Quien recibe** entra a su calendario web y solicita abrir la casilla del día disponible.
3. **El Agente IA Curador (`agent`)** lee los gustos de la pareja, negocia una sorpresa mediante **HTTP 402** (con `request_id` único) y ejecuta el pago autónomo contra el contrato inteligente.
4. **Soroban actúa como juez implacable:** si el agente intenta gastar de más, abrir un día futuro, repetir una casilla, reutilizar un `request_id` o pagar a un comercio no autorizado, la simulación/transacción se revierte antes de mover un solo stroop.

### Modelo de Confianza y Reparto de Responsabilidades
* **Owner:** Deposita los fondos y autoriza la `whitelist`, el `daily_limit`, el `start_timestamp` y la dirección del `agent`.
* **Agente:** Propone `merchant`, `amount` y `request_id` al invocar `unlock_day_and_pay`.
* **Contrato Soroban:** No confía en la propuesta; valida autorización del agente, whitelist, `0 < amount <= daily_limit`, saldo suficiente, ventana temporal activa, unicidad del día (`claimed_mask`) y no reutilización del `request_id`.
* **Transparencia explícita para el Owner:** Al crear la bóveda, la UI informa claramente que el `owner` autoriza al agente a pagar cualquier importe hasta `daily_limit` a cualquiera de los comercios de la `whitelist`, una vez por ventana de 24 horas. La `whitelist` no garantiza el precio ni la entrega del bien; esas verificaciones corresponden al agente y al flujo comercial. *(Mejora futura opcional: límites individuales por comercio o catálogo firmado).*

---

## 2. Arquitectura de Punta a Punta

```text
[Quien Regala (Owner)] ──(Wallets Kit / Fase Bonus: Passkey+Relayer)──▶ [Next.js Frontend] ──▶ [Soroban Vault Contract]
                                                                                 │                        ▲
[Pareja / Juez] ───────────────────────(Abre casilla / Demo)─────────────────────┤                        │
                                                                                 ▼                        │
                                                                        [Agente IA (Gemini)]              │ (Valida agent,
                                                                                 │                        │  ventana 24h,
                                                                      (1. Solicita recurso)               │  bitmask, límite,
                                                                                 ▼                        │  saldo, whitelist
                                                                    [Comercios Mock HTTP 402]             │  y request_id)
                                                                     (2. Responde 402 +                   │
                                                                         request_id + expiración)         │
                                                                                 │                        │
                                                                      (3. Ejecuta unlock_day_and_pay) ────┘
                                                                                 │
                                                                      (4. Verifica tx confirmada vía
                                                                          RPC getTransaction + quema request_id)
                                                                                 ▼
                                                                   [Entrega Sorpresa + Indexador getEvents]
                                                                                 │
                                                                                 ▼
                                                                      [Supabase PostgreSQL]
```

---

## 3. Stack Tecnológico y Versiones Exactas

### Versiones Obligatorias (Protocolo 30 "Bell")
* **Node.js:** `>= 22.12`
* **Stellar CLI:** `30.0.1`
* **Soroban Rust SDK:** `30.0.0` (target `wasm32v1-none`)
* **Stellar JavaScript SDK:** `@stellar/stellar-sdk` `17.4.0`

### Capa Blockchain (Validada con Raven MCP)
* **Base del proyecto:** `stellar scaffold init` (auditar `Cargo.toml` y `package.json` post-init para fijar SDK 30.0.0 y JS SDK 17.4.0).
* **Asistencia IA (Antigravity):** `Stellar Raven MCP` (`https://raven.stellar.org/mcp`), `Stellar Skills` y `llms.txt`.
* **Activo en Testnet:** **XLM nativo (SAC)** en `i128` expresado en **stroops** (`1 XLM = 10_000_000 stroops`).
  * Comando oficial para derivar el Contract ID del XLM SAC en Testnet:
    ```bash
    stellar contract id asset --asset native --network testnet
    ```
* **Conexión de billeteras (Core — Días 1–7):** `Stellar Wallets Kit` + `Varial` (antes Freighter).
* **Pagos HTTP 402 (Opción A):** Adaptador propio sobre el estándar HTTP 402 con `request_id` único verificado directamente contra el RPC de Stellar (`getTransaction`), dado que el Facilitator estándar de Stellar solo valida llamadas directas a `transfer`.
* **Indexación y pruebas:** RPC estándar de Testnet usando **`getTransaction`** (verificación inmediata en comercio) y **`getEvents`** (indexación de `DayUnlocked` con paginación y persistencia de cursor en Supabase). *No se usa `queryEvents` (beta).*
* **Fase Bonus (Días 8–9):** `smart-account-kit` (Passkeys) + `@openzeppelin/relayer-plugin-channels` (`ChannelsClient` en `https://channels.openzeppelin.com/testnet`, API key solo en servidor).

### Capa Web, IA y Datos (Off-Chain)
* **Frontend & Backend:** Next.js (App Router) + TypeScript + Tailwind CSS
* **Agente IA:** Google Gemini API (`gemini-2.5-flash` con *Tool Calling*)
* **Base de datos:** Supabase (PostgreSQL)
* **Despliegue:** Vercel

---

## 4. Desglose de Features y Ensamblaje por Capas

### Capa 1: Contrato Inteligente en Soroban (`contracts/gift-vault`)
**Lenguaje:** Rust (`soroban-sdk = "30.0.0"`)

El contrato se congela en los Días 1–2 y **no contiene `demo_mode` ni puertas traseras**.

#### Reglas de Implementación (SDK 30.0.0)
* **Almacenamiento `persistent()` + TTL:** Guardar cada `Vault` bajo `DataKey::Vault(u64)` y cada `request_id` consumido bajo `DataKey::UsedRequest(BytesN<32>)` en `env.storage().persistent()`. Llamar a `extend_ttl(threshold, extend_to)` tanto en la instancia como en las llaves persistentes en cada escritura/lectura relevante. Nunca usar `temporary()` para saldos.
* **Tiempo (`env.ledger().timestamp()`):** Usa segundos UNIX (`closeTime`). Validar siempre `now >= start_timestamp` antes de restar y calcular la ventana activa con `(now - start_timestamp) / 86_400`.
* **Bitmask `u32`:** Exigir `total_days >= 1 && total_days <= 32` y `day_index < vault.total_days` antes de evaluar `1u32 << day_index`.
* **Transferencias SAC:** Pasar `&Address` directamente a `token::Client::new(&env, &vault.token).transfer(&from, &to, &amount)` (sin `.into()`).
* **Eventos tipados:** Usar `#[contractevent]` y `.publish(&env)`.
* **Patrón *Checks-Effects-Interactions*:** Actualizar `remaining_balance`, `claimed_mask` y marcar `UsedRequest(request_id)` antes de llamar a `token.transfer`.

#### Estructuras de Datos y Errores
```rust
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    NextVaultId,
    Vault(u64),
    UsedRequest(BytesN<32>),
}

#[contracttype]
#[derive(Clone)]
pub struct Vault {
    pub owner: Address,
    pub agent: Address,
    pub token: Address,                // XLM SAC en Testnet
    pub remaining_balance: i128,       // En stroops (contabilidad aislada)
    pub daily_limit: i128,             // En stroops (máximo por casilla)
    pub start_timestamp: u64,          // Segundos UNIX
    pub total_days: u32,               // 1..=32
    pub claimed_mask: u32,             // 1 apertura por ventana de 24h
    pub whitelist: Vec<Address>,       // Comercios permitidos
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum VaultError {
    InvalidParams = 1,                 // deposit/limit/amount <= 0, total_days fuera de 1..=32, whitelist vacía
    VaultNotFound = 2,
    InvalidDayIndex = 3,               // day_index >= total_days || day_index >= 32
    DayLocked = 4,                     // now < start_timestamp || ((now - start_timestamp) / 86_400) < day_index
    DayAlreadyClaimed = 5,             // (claimed_mask & (1 << day_index)) != 0
    ExceedsDailyLimit = 6,             // amount > daily_limit
    MerchantNotWhitelisted = 7,        // !whitelist.contains(&merchant)
    InsufficientBalance = 8,           // amount > remaining_balance
    RequestAlreadyUsed = 9,            // UsedRequest(request_id) ya existe
}

#[contractevent]
pub struct DayUnlocked {
    #[topic]
    pub vault_id: u64,
    pub day_index: u32,
    pub merchant: Address,
    pub amount: i128,
    pub request_id: BytesN<32>,
}
```

#### Funciones Principales
1. **`create_vault(owner, agent, token, initial_deposit, daily_limit, start_timestamp, total_days, whitelist) -> Result<u64, VaultError>`**
   * `owner.require_auth()`.
   * Valida parámetros (`initial_deposit > 0`, `daily_limit > 0`, `1..=32` días, `!whitelist.is_empty()`).
   * Transfiere atómicamente `initial_deposit` del `owner` al contrato, guarda `Vault` en `persistent()`, extiende TTL y devuelve `vault_id`.
2. **`unlock_day_and_pay(vault_id: u64, day_index: u32, merchant: Address, amount: i128, request_id: BytesN<32>) -> Result<(), VaultError>`**
   * Carga `Vault` (`VaultNotFound`), exige `vault.agent.require_auth()`.
   * Valida en orden: `amount > 0`, `day_index < vault.total_days && day_index < 32`, `request_id` no usado (`RequestAlreadyUsed`), ventana de 24h activa (`DayLocked`), casilla no reclamada (`DayAlreadyClaimed`), `amount <= vault.daily_limit` (`ExceedsDailyLimit`), `amount <= vault.remaining_balance` (`InsufficientBalance`), `merchant` en `whitelist` (`MerchantNotWhitelisted`).
   * Actualiza estado (`remaining_balance -= amount`, `claimed_mask |= 1u32 << day_index`, guarda `UsedRequest(request_id) = true`), extiende TTL, ejecuta `token_client.transfer(&contract_addr, &merchant, &amount)` y publica `DayUnlocked`.
3. **`withdraw_remaining(vault_id: u64) -> Result<i128, VaultError>`**
   * Exige `vault.owner.require_auth()`, pone `remaining_balance = 0`, guarda estado, extiende TTL y transfiere el saldo al `owner`.
4. **`get_vault(vault_id: u64) -> Result<Vault, VaultError>`**
   * Consulta de solo lectura.

#### Pruebas Unitarias Obligatorias (`cargo test`)
1. `test_happy_path_unlock_and_pay` (verifica saldos en stroops, bitmask, `UsedRequest` y evento `DayUnlocked`).
2. `test_fails_when_day_is_locked` (`DayLocked`, incluyendo `now < start_timestamp` y día futuro).
3. `test_fails_when_day_index_out_of_bounds` (`InvalidDayIndex`).
4. `test_fails_when_exceeds_daily_limit` (`ExceedsDailyLimit`).
5. `test_fails_when_merchant_not_whitelisted` (`MerchantNotWhitelisted`).
6. `test_fails_double_claim` (`DayAlreadyClaimed`).
7. `test_fails_reused_request_id` (`RequestAlreadyUsed`).
8. `test_vault_balance_isolation_on_withdraw` (dos bóvedas distintas no pueden tocar fondos ajenos).

---

### Capa 2: Comercios Mock HTTP 402 (`src/app/api/merchants/*`)
**Lenguaje:** TypeScript (Next.js API Routes)

#### Flujo HTTP 402 con Anti-Replay
1. **Cotización (`POST /api/merchants/[slug]` sin pago):** Genera un `request_id` único (32 bytes hex) con expiración de 5 minutos, lo guarda como `pending` en Supabase (vinculado a `merchant`, `amount_stroops`, `vault_id`, `day_index`) y responde **`HTTP 402 Payment Required`** con `{ network: "testnet", contract_id, asset: "XLM_SAC", merchant_address, amount_stroops, request_id, expires_at }`.
2. **Liquidación:** El Agente valida los datos y ejecuta `unlock_day_and_pay(..., request_id)`.
3. **Verificación y entrega (`POST /api/merchants/[slug]` con cabecera `X-Payment-Tx: <tx_hash>` y `X-Request-Id: <request_id>`):**
   * Verifica que el `request_id` exista, siga `pending` y no haya expirado.
   * Consulta **`getTransaction(tx_hash)`** en el RPC de Stellar Testnet.
   * Comprueba que la transacción fue exitosa (`SUCCESS`), invocó el `contract_id` esperado y emitió el evento `DayUnlocked` coincidente en `vault_id`, `day_index`, `merchant`, `amount` y `request_id`.
   * Marca el `request_id` como `consumed` (atómico) y devuelve el payload de la sorpresa.

#### Catálogo de Comercios (Ejemplo con `daily_limit = 5 XLM`)
| Endpoint | Nombre | Precio | ¿En Whitelist? | Propósito en la Demo |
| :--- | :--- | :--- | :--- | :--- |
| `/api/merchants/coffee` | Café & Nota Romántica | `3 XLM` | Sí | **Caso Aprobado:** Cupón visual + dedicatoria personalizada. |
| `/api/merchants/poem-art` | Poema + Postal IA | `4 XLM` | Sí | **Caso Aprobado:** Poema generado con gustos de la pareja. |
| `/api/merchants/luxury-spa` | Spa de Lujo | `50 XLM` | Sí | **Caso Bloqueado 1:** `Error(Contract, #6): ExceedsDailyLimit`. |
| `/api/merchants/shady-store` | Tienda Desconocida | `2 XLM` | No | **Caso Bloqueado 2:** `Error(Contract, #7): MerchantNotWhitelisted`. |

---

### Capa 3: Agente IA Curador, Indexador `getEvents` y Simulador de Ataques
* **Agente (`/api/agent/unlock`):** Recibe `vault_id` y `day_index`, lee preferencias desde Supabase, usa Gemini (`gemini-2.5-flash` + *tool calling*) para elegir comercio, negocia el `HTTP 402`, firma `unlock_day_and_pay` con la llave del agente (en servidor) y reclama la sorpresa.
* **Simulador de Ataques (`/api/agent/simulate-attack`):** Ejecuta `simulateTransaction` contra el RPC de Testnet (instantáneo y gratis) para los 3 escenarios de ataque y devuelve el error estructurado crudo de Soroban (`#4 DayLocked`, `#6 ExceedsDailyLimit`, `#7 MerchantNotWhitelisted`).
* **Indexador (`getEvents`):** Endpoint `/api/indexer/sync` que consulta `getEvents` sobre el `contract_id` guardando el `cursor` en Supabase (`indexer_state`) para mantener sincronizados los eventos `DayUnlocked` sin depender de `queryEvents` beta.

---

### Capa 4: Base de Datos Off-Chain (Supabase PostgreSQL)
```sql
CREATE TABLE vaults_meta (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  soroban_vault_id BIGINT NOT NULL UNIQUE,
  contract_id TEXT NOT NULL,
  giver_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_preferences TEXT NOT NULL,
  theme TEXT DEFAULT 'advent-winter',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE payment_requests (
  request_id TEXT PRIMARY KEY, -- 64 hex chars (32 bytes)
  soroban_vault_id BIGINT NOT NULL,
  day_index INT NOT NULL,
  merchant_slug TEXT NOT NULL,
  merchant_address TEXT NOT NULL,
  amount_stroops BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | consumed | expired
  tx_hash TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE unlocked_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  soroban_vault_id BIGINT NOT NULL,
  day_index INT NOT NULL,
  merchant_name TEXT NOT NULL,
  amount_stroops BIGINT NOT NULL,
  tx_hash TEXT NOT NULL,
  request_id TEXT NOT NULL,
  surprise_payload JSONB NOT NULL,
  unlocked_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(soroban_vault_id, day_index)
);

CREATE TABLE indexer_state (
  contract_id TEXT PRIMARY KEY,
  last_cursor TEXT,
  last_ledger BIGINT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

### Capa 5: Frontend, Modo Demo Sin Colisiones e Inspector On-Chain
1. **Landing (`/`) + "Probar Modo Demo (Jueces)" en 1 Clic:**
   * Una cuenta patrocinadora pre-fondeada en Testnet (en el backend) crea un `vault_id` virgen al vuelo con `start_timestamp = now` (Día 0 abierto al instante, Días 1–11 bloqueados de forma real) y redirige a `/vault/[nuevo_id]` en ~5 segundos. Cero colisiones entre jueces y sin depender de Friendbot en vivo.
2. **Creación de Bóveda (`/create`):**
   * Conexión con **Stellar Wallets Kit** (Varial) y aviso explícito del modelo de confianza antes de firmar.
   * *(Fase Bonus Días 8–9)*: Opción con `smart-account-kit` (Passkeys) + `ChannelsClient` (OZ Relayer).
3. **Calendario Interactivo (`/vault/[id]`):**
   * Cuadrícula de casillas con cuenta regresiva real de 24h para días futuros, tarjeta de sorpresa para días abiertos y enlace directo a Stellar Lab.
4. **Inspector On-Chain & Pruebas de Seguridad:**
   * Muestra `Contract ID`, `Vault ID`, `remaining_balance` (en XLM), feed de eventos `DayUnlocked` (indexados vía `getEvents`) y **3 botones de ataque simulado** (`simulateTransaction`):
     * *Spa de Lujo (50 XLM)* → `Error(Contract, #6): ExceedsDailyLimit`
     * *Tienda Desconocida* → `Error(Contract, #7): MerchantNotWhitelisted`
     * *Abrir Día 2 (futuro)* → `Error(Contract, #4): DayLocked`

---

## 5. Hoja de Ruta (17 al 29 de diciembre)

* **Días 1–2 (17–18 dic) — Cimientos y Contrato Congelado:**
  * Conectar Stellar Raven MCP en Antigravity, correr `stellar scaffold init` y fijar versiones (`30.0.0` / `30.0.1` / `17.4.0`).
  * Implementar `gift-vault` en Rust con `remaining_balance`, `claimed_mask`, `UsedRequest`, `persistent()` + `extend_ttl`, pasar las 8 pruebas de `cargo test` y desplegar en Testnet.
* **Días 3–4 (19–20 dic) — Vertical Slice Funcional (Hito Crítico):**
  * Construir los 4 endpoints HTTP 402 con `request_id` y verificación `getTransaction`.
  * Integrar Gemini API (*tool calling*) ejecutando `unlock_day_and_pay`.
  * UI básica funcional con Stellar Wallets Kit creando bóveda y abriendo el Día 0 de punta a punta.
* **Días 5–7 (21–23 dic) — Supabase, Modo Demo 1-Clic e Inspector On-Chain:**
  * Conectar Supabase (`vaults_meta`, `payment_requests`, `unlocked_days`, `indexer_state`).
  * Implementar cuenta patrocinadora para **"Probar Modo Demo (Jueces)"** en 1 clic.
  * Construir **Inspector On-Chain** con indexador `getEvents` y los 3 botones de simulación de ataque, y pulir la UI del Calendario de Adviento.
* **Días 8–9 (24–25 dic) — Fase Bonus (Passkeys + OZ Relayer):**
  * Integrar `smart-account-kit` + `@openzeppelin/relayer-plugin-channels` sobre la base estable, sin tocar el contrato Soroban.
* **Días 10–11 (26–27 dic) — Despliegue, Auditoría y Video:**
  * Desplegar en Vercel, probar en incógnito como juez, auditar cero llaves privadas en el repo, completar `README.md` y grabar video demo de 2–3 minutos.
* **Día 12 (28–29 dic, antes de las 15:00 UTC-5) — Entrega en DoraHacks.**

## 6. Checklist Final de Entrega (DoraHacks)
* [ ] Repositorio público en GitHub (commits entre el 14 y el 29 de diciembre).
* [ ] Cero llaves privadas o API keys expuestas (`.env.example` documentado).
* [ ] Contrato compilando limpio en Protocolo 30 con las 8 pruebas de `cargo test` pasando.
* [ ] `Contract ID` y al menos 2 `transaction hashes` reales en Testnet documentados en `README.md`.
* [ ] Enlace en vivo en Vercel con botón **"Probar Modo Demo (Jueces)"** creando bóvedas frescas sin fricción.
* [ ] Video demo corto (2–3 min) mostrando flujo aprobado y los 3 bloqueos en vivo de Soroban.