import assert from "node:assert/strict";

const BASE_URL = process.env.BASE_URL?.trim() || "http://localhost:3000";

async function postJson(
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Non-JSON response from ${path} (${res.status}): ${text}`);
  }
  return { status: res.status, json };
}

async function getJson(path: string) {
  const res = await fetch(`${BASE_URL}${path}`);
  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Non-JSON response from GET ${path} (${res.status}): ${text}`);
  }
  return { status: res.status, json };
}

async function main() {
  console.log("=== Smart Gift Vault v2 — Live Stellar Testnet E2E Verification ===");
  console.log(`Target server: ${BASE_URL}\n`);

  // Scenario 1: Create fresh demo vault (v2 ABI with treasury & 100 bps protocol fee)
  console.log("[1/6] Creating fresh demo vault via POST /api/demo/create-vault...");
  const s1 = await postJson("/api/demo/create-vault", { vaultProfile: "gift" });
  assert.equal(s1.status, 200, `Expected 200, got ${s1.status}: ${JSON.stringify(s1.json)}`);
  const vault1Id = s1.json.vaultId as number;
  assert.ok(typeof vault1Id === "number" && vault1Id > 0, "vaultId must be positive");
  assert.ok(typeof s1.json.txHash === "string" && s1.json.txHash.length > 0, "txHash missing");
  const vault1State = s1.json.vault as Record<string, unknown>;
  assert.equal(vault1State.remainingBalanceXlm, "480");
  assert.equal(vault1State.feeBps, 100);
  assert.equal(vault1State.assetSymbol, "XLM");
  assert.ok(typeof vault1State.treasury === "string" && vault1State.treasury.startsWith("G"));
  console.log(`  PASS: Vault #${vault1Id} created on Testnet! feeBps=${vault1State.feeBps} treasury=${vault1State.treasury}`);
  console.log(`        txHash=${s1.json.txHash}`);
  console.log(`        Contract: ${s1.json.contractId}`);
  console.log(`        Explorer: ${s1.json.explorerUrl}\n`);

  // Scenario 2: Open Day 0 with coffee (28 XLM gross -> 27.72 merchant + 0.28 treasury)
  console.log("[2/6] Opening Day 0 with merchant 'coffee' via POST /api/agent/open-day...");
  const s2 = await postJson("/api/agent/open-day", {
    vaultId: vault1Id,
    dayIndex: 0,
    recipientName: "Maya",
    preferences: "Loves specialty coffee and thoughtful daily notes",
    forcedMerchantSlug: "coffee",
  });
  assert.equal(s2.status, 200, `Expected 200, got ${s2.status}: ${JSON.stringify(s2.json)}`);
  assert.equal(s2.json.blocked, false);
  const day0TxHash = s2.json.txHash as string;
  const day0Payment = s2.json.payment as Record<string, unknown>;
  const day0RequestId = day0Payment.requestId as string;
  const day0Surprise = s2.json.surprise as Record<string, unknown>;
  assert.ok(day0TxHash && day0TxHash.length > 0, "Day 0 txHash missing");
  assert.equal(day0Payment.verifiedOnChain, true);
  assert.equal(day0Payment.grossAmount, "28");
  assert.equal(day0Payment.feeAmount, "0.28");
  assert.equal(day0Payment.merchantAmount, "27.72");
  assert.equal(day0Payment.feeBps, 100);
  assert.equal(day0Payment.assetSymbol, "XLM");
  assert.ok(day0Surprise.voucherCode, "Coffee voucherCode missing");
  console.log(`  PASS: Day 0 unlocked & split! gross=28 XLM, merchant=27.72 XLM, fee=0.28 XLM`);
  console.log(`        txHash=${day0TxHash}`);
  console.log(`        requestId=${day0RequestId}`);
  console.log(`        voucherCode=${day0Surprise.voucherCode}`);

  // Verify RPC getEvents aggregates (retry briefly for 1-ledger RPC indexing lag)
  let evRes = await getJson(`/api/vaults/${vault1Id}/events`);
  for (let i = 0; i < 3; i++) {
    const evs = evRes.json.events as unknown[] | undefined;
    if (evRes.status === 200 && Array.isArray(evs) && evs.length > 0) break;
    await new Promise((r) => setTimeout(r, 1500));
    evRes = await getJson(`/api/vaults/${vault1Id}/events`);
  }
  assert.equal(evRes.status, 200, `Expected 200 from events endpoint, got ${evRes.status}`);
  assert.equal(evRes.json.totalGrossVolume, "28");
  assert.equal(evRes.json.totalMerchantPayout, "27.72");
  assert.equal(evRes.json.totalProtocolRevenue, "0.28");
  console.log(`  PASS: RPC getEvents aggregates verified (gross=28, payout=27.72, revenue=0.28)\n`);

  // Scenario 3: Attempt Day 3 (time-locked) immediately -> DayLocked
  console.log("[3/6] Attempting Day 3 immediately -> expect Soroban DayLocked...");
  const s3 = await postJson("/api/agent/open-day", {
    vaultId: vault1Id,
    dayIndex: 3,
    forcedMerchantSlug: "poem",
  });
  assert.equal(s3.status, 400, `Expected 400, got ${s3.status}: ${JSON.stringify(s3.json)}`);
  assert.equal(s3.json.blocked, true);
  assert.equal(s3.json.errorName, "DayLocked");
  assert.equal(s3.json.errorCode, 5);
  console.log(`  PASS: Blocked in simulation -> errorCode=${s3.json.errorCode} (${s3.json.errorName})\n`);

  // Scenario 4: Attempt Day 0 again -> DayAlreadyClaimed
  console.log("[4/6] Attempting Day 0 again -> expect Soroban DayAlreadyClaimed...");
  const s4 = await postJson("/api/agent/open-day", {
    vaultId: vault1Id,
    dayIndex: 0,
    forcedMerchantSlug: "coffee",
  });
  assert.equal(s4.status, 400, `Expected 400, got ${s4.status}: ${JSON.stringify(s4.json)}`);
  assert.equal(s4.json.blocked, true);
  assert.equal(s4.json.errorName, "DayAlreadyClaimed");
  assert.equal(s4.json.errorCode, 6);
  console.log(`  PASS: Blocked in simulation -> errorCode=${s4.json.errorCode} (${s4.json.errorName})\n`);

  // Scenario 5: Second vault -> luxury (ExceedsDailyLimit), shady (MerchantNotWhitelisted), replay (409)
  console.log("[5/6] Creating Vault #2 for policy & anti-replay checks...");
  const s5Vault = await postJson("/api/demo/create-vault", {});
  assert.equal(s5Vault.status, 200, `Expected 200, got ${s5Vault.status}`);
  const vault2Id = s5Vault.json.vaultId as number;
  console.log(`  Created Vault #${vault2Id} (txHash=${s5Vault.json.txHash})`);

  console.log("  [5a] Testing 'luxury' (200 XLM > 40 XLM limit) -> expect ExceedsDailyLimit...");
  const s5a = await postJson("/api/agent/open-day", {
    vaultId: vault2Id,
    dayIndex: 0,
    forcedMerchantSlug: "luxury",
  });
  assert.equal(s5a.status, 400, `Expected 400, got ${s5a.status}: ${JSON.stringify(s5a.json)}`);
  assert.equal(s5a.json.blocked, true);
  assert.equal(s5a.json.errorName, "ExceedsDailyLimit");
  assert.equal(s5a.json.errorCode, 8);
  console.log(`  PASS [5a]: Blocked -> errorCode=${s5a.json.errorCode} (${s5a.json.errorName})`);

  console.log("  [5b] Testing 'shady' (not whitelisted) -> expect MerchantNotWhitelisted...");
  const s5b = await postJson("/api/agent/open-day", {
    vaultId: vault2Id,
    dayIndex: 0,
    forcedMerchantSlug: "shady",
  });
  assert.equal(s5b.status, 400, `Expected 400, got ${s5b.status}: ${JSON.stringify(s5b.json)}`);
  assert.equal(s5b.json.blocked, true);
  assert.equal(s5b.json.errorName, "MerchantNotWhitelisted");
  assert.equal(s5b.json.errorCode, 10);
  console.log(`  PASS [5b]: Blocked -> errorCode=${s5b.json.errorCode} (${s5b.json.errorName})`);

  console.log("  [5c] Replaying Day 0 requestId & txHash against /api/merchants/coffee -> expect 409 Conflict...");
  const s5c = await postJson(
    "/api/merchants/coffee",
    { vaultId: vault1Id, dayIndex: 0 },
    {
      "X-Payment-Tx-Hash": day0TxHash,
      "X-Request-Id": day0RequestId,
    }
  );
  assert.equal(s5c.status, 409, `Expected 409, got ${s5c.status}: ${JSON.stringify(s5c.json)}`);
  assert.equal(s5c.json.error, "RequestAlreadyUsed");
  console.log(`  PASS [5c]: Replay rejected -> HTTP 409 (${s5c.json.error})\n`);

  // Scenario 6: Attack #6 — Protocol Fee Cap Guard (fee_bps = 501 > MAX_FEE_BPS 500)
  console.log("[6/6] Simulating Attack #6 (create_vault fee_bps=501) -> expect InvalidFeeBps (#13)...");
  const s6 = await postJson("/api/agent/fee-cap-attack", { vaultId: vault1Id });
  assert.equal(s6.status, 400, `Expected 400, got ${s6.status}: ${JSON.stringify(s6.json)}`);
  assert.equal(s6.json.blocked, true);
  assert.equal(s6.json.errorCode, 13);
  assert.equal(s6.json.errorName, "InvalidFeeBps");
  console.log(`  PASS [6]: Blocked in simulation -> errorCode=${s6.json.errorCode} (${s6.json.errorName})\n`);

  console.log("=== ALL 6 LIVE TESTNET v2 E2E SCENARIOS PASSED ===");
  console.log(`SUMMARY_DAY0_TX_HASH=${day0TxHash}`);
}

main().catch((err) => {
  console.error("E2E verification FAILED:", err);
  process.exit(1);
});
