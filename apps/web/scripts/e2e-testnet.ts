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

async function main() {
  console.log("=== Smart Gift Vault — Live Stellar Testnet E2E Verification ===");
  console.log(`Target server: ${BASE_URL}\n`);

  // Scenario 1: Create fresh demo vault
  console.log("[1/5] Creating fresh demo vault via POST /api/demo/create-vault...");
  const s1 = await postJson("/api/demo/create-vault", {});
  assert.equal(s1.status, 200, `Expected 200, got ${s1.status}: ${JSON.stringify(s1.json)}`);
  const vault1Id = s1.json.vaultId as number;
  assert.ok(typeof vault1Id === "number" && vault1Id > 0, "vaultId must be positive");
  assert.ok(typeof s1.json.txHash === "string" && s1.json.txHash.length > 0, "txHash missing");
  const vault1State = s1.json.vault as Record<string, unknown>;
  assert.equal(vault1State.remainingBalanceXlm, "480");
  console.log(`  PASS: Vault #${vault1Id} created on Testnet! txHash=${s1.json.txHash}`);
  console.log(`        Contract: ${s1.json.contractId}`);
  console.log(`        Explorer: ${s1.json.explorerUrl}\n`);

  // Scenario 2: Open Day 0 with coffee (HTTP 402 -> Soroban -> RPC verify -> 200 OK)
  console.log("[2/5] Opening Day 0 with merchant 'coffee' via POST /api/agent/open-day...");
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
  assert.ok(day0Surprise.voucherCode, "Coffee voucherCode missing");
  console.log(`  PASS: Day 0 unlocked & paid! txHash=${day0TxHash}`);
  console.log(`        requestId=${day0RequestId}`);
  console.log(`        voucherCode=${day0Surprise.voucherCode}`);
  console.log(`        Explorer: ${s2.json.explorerUrl}\n`);

  // Scenario 3: Attempt Day 3 (time-locked) immediately -> DayLocked
  console.log("[3/5] Attempting Day 3 immediately -> expect Soroban DayLocked...");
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
  console.log("[4/5] Attempting Day 0 again -> expect Soroban DayAlreadyClaimed...");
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
  console.log("[5/5] Creating Vault #2 for policy & anti-replay checks...");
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

  console.log("=== ALL 5 LIVE TESTNET E2E SCENARIOS PASSED ===");
  console.log(`SUMMARY_DAY0_TX_HASH=${day0TxHash}`);
}

main().catch((err) => {
  console.error("E2E verification FAILED:", err);
  process.exit(1);
});
