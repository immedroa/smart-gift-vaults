import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

const RPC_URL = "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = Networks.TESTNET;
const FRIENDBOT_URL = "https://friendbot.stellar.org";

async function fundAccount(publicKey: string, label: string): Promise<void> {
  const url = `${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url);
    if (res.ok) {
      console.log(`  [Friendbot] Funded ${label}: ${publicKey}`);
      return;
    }
    const text = await res.text();
    console.warn(`  [Friendbot] Attempt ${attempt} failed for ${label}: ${res.status} ${text}`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Failed to fund ${label} (${publicKey}) via Friendbot`);
}

async function pollTx(
  server: rpc.Server,
  hash: string
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  for (let i = 0; i < 40; i++) {
    const res = await server.getTransaction(hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return res;
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${hash} failed on-chain`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for transaction ${hash}`);
}

async function main() {
  console.log("=== Stellar Gift Vault — Testnet Deployment ===");
  const server = new rpc.Server(RPC_URL);

  // 1. Official Native XLM SAC Contract ID on Testnet
  const xlmSacId = Asset.native().contractId(NETWORK_PASSPHRASE);
  console.log(`XLM_SAC_ID: ${xlmSacId}`);

  // 2. Generate 6 test accounts
  const sponsor = Keypair.random();
  const agent = Keypair.random();
  const merchantCoffee = Keypair.random();
  const merchantPoem = Keypair.random();
  const merchantLuxury = Keypair.random();
  const merchantShady = Keypair.random();

  console.log("\nFunding 6 Testnet accounts via Friendbot...");
  await fundAccount(sponsor.publicKey(), "sponsor");
  await fundAccount(agent.publicKey(), "agent");
  await fundAccount(merchantCoffee.publicKey(), "merchant_coffee");
  await fundAccount(merchantPoem.publicKey(), "merchant_poem");
  await fundAccount(merchantLuxury.publicKey(), "merchant_luxury");
  await fundAccount(merchantShady.publicKey(), "merchant_shady");

  // 3. Read compiled WASM
  const wasmPath = path.resolve(
    process.cwd(),
    "../../target/wasm32v1-none/release/gift_vault.wasm"
  );
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`WASM file not found at ${wasmPath}`);
  }
  const wasm = fs.readFileSync(wasmPath);
  const expectedWasmHash = crypto.createHash("sha256").update(wasm).digest();
  console.log(`\nLoaded WASM (${wasm.length} bytes), sha256=${expectedWasmHash.toString("hex")}`);

  // 4. Upload WASM
  console.log("Uploading WASM to Stellar Testnet...");
  let sponsorAccount = await server.getAccount(sponsor.publicKey());
  let uploadTx = new TransactionBuilder(sponsorAccount, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.uploadContractWasm({ wasm }))
    .setTimeout(60)
    .build();

  uploadTx = await server.prepareTransaction(uploadTx);
  uploadTx.sign(sponsor);

  const uploadSend = await server.sendTransaction(uploadTx);
  if (uploadSend.status === "ERROR") {
    throw new Error(`WASM upload rejected: ${JSON.stringify(uploadSend.errorResult)}`);
  }
  const uploadResult = await pollTx(server, uploadSend.hash);
  console.log(`WASM uploaded! txHash=${uploadSend.hash} (ledger ${uploadResult.ledger})`);

  const wasmHashBuf = uploadResult.returnValue
    ? Buffer.from(scValToNative(uploadResult.returnValue) as Uint8Array)
    : expectedWasmHash;

  // 5. Create Contract Instance
  console.log("Deploying gift-vault contract instance...");
  sponsorAccount = await server.getAccount(sponsor.publicKey());
  let deployTx = new TransactionBuilder(sponsorAccount, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.createCustomContract({
        address: Address.fromString(sponsor.publicKey()),
        wasmHash: wasmHashBuf,
        salt: crypto.randomBytes(32),
      })
    )
    .setTimeout(60)
    .build();

  deployTx = await server.prepareTransaction(deployTx);
  deployTx.sign(sponsor);

  const deploySend = await server.sendTransaction(deployTx);
  if (deploySend.status === "ERROR") {
    throw new Error(`Contract deploy rejected: ${JSON.stringify(deploySend.errorResult)}`);
  }
  const deployResult = await pollTx(server, deploySend.hash);
  if (!deployResult.returnValue) {
    throw new Error("Deploy transaction did not return a contract address");
  }
  const contractId = Address.fromScVal(deployResult.returnValue).toString();
  console.log(`Contract deployed! CONTRACT_ID=${contractId}`);
  console.log(`Deploy txHash=${deploySend.hash} (ledger ${deployResult.ledger})`);

  // 6. Write .env.local (never log secrets) and .env.example
  const envLocalPath = path.resolve(process.cwd(), ".env.local");
  const envExamplePath = path.resolve(process.cwd(), ".env.example");

  const existingGeminiKey = process.env.GEMINI_API_KEY ?? "";

  const envLocalContent = [
    `STELLAR_NETWORK=testnet`,
    `STELLAR_RPC_URL=${RPC_URL}`,
    `GIFT_VAULT_CONTRACT_ID=${contractId}`,
    `XLM_SAC_ID=${xlmSacId}`,
    ``,
    `SPONSOR_PUBLIC_KEY=${sponsor.publicKey()}`,
    `SPONSOR_SECRET_KEY=${sponsor.secret()}`,
    `AGENT_PUBLIC_KEY=${agent.publicKey()}`,
    `AGENT_SECRET_KEY=${agent.secret()}`,
    ``,
    `MERCHANT_COFFEE_PUBLIC_KEY=${merchantCoffee.publicKey()}`,
    `MERCHANT_POEM_PUBLIC_KEY=${merchantPoem.publicKey()}`,
    `MERCHANT_LUXURY_PUBLIC_KEY=${merchantLuxury.publicKey()}`,
    `MERCHANT_SHADY_PUBLIC_KEY=${merchantShady.publicKey()}`,
    ``,
    `GEMINI_API_KEY=${existingGeminiKey}`,
    ``,
  ].join("\n");

  const envExampleContent = [
    `STELLAR_NETWORK=testnet`,
    `STELLAR_RPC_URL=https://soroban-testnet.stellar.org`,
    `GIFT_VAULT_CONTRACT_ID=C...`,
    `XLM_SAC_ID=CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`,
    ``,
    `SPONSOR_PUBLIC_KEY=G...`,
    `SPONSOR_SECRET_KEY=S...`,
    `AGENT_PUBLIC_KEY=G...`,
    `AGENT_SECRET_KEY=S...`,
    ``,
    `MERCHANT_COFFEE_PUBLIC_KEY=G...`,
    `MERCHANT_POEM_PUBLIC_KEY=G...`,
    `MERCHANT_LUXURY_PUBLIC_KEY=G...`,
    `MERCHANT_SHADY_PUBLIC_KEY=G...`,
    ``,
    `GEMINI_API_KEY=`,
    `GEMINI_MODEL=gemini-3.5-flash-lite`,
    `SUPABASE_URL=`,
    `SUPABASE_SERVICE_ROLE_KEY=`,
    ``,
  ].join("\n");

  fs.writeFileSync(envLocalPath, envLocalContent, { encoding: "utf8" });
  fs.writeFileSync(envExamplePath, envExampleContent, { encoding: "utf8" });

  console.log("\nWrote .env.local (gitignored) and .env.example (no secrets logged).");
  console.log("=== Deployment Complete ===");
}

main().catch((err) => {
  console.error("Deployment failed:", err);
  process.exit(1);
});
