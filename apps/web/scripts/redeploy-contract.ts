import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  Address,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

const RPC_URL =
  process.env.STELLAR_RPC_URL?.trim() || "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = Networks.TESTNET;

async function main() {
  const sponsorSecret = process.env.SPONSOR_SECRET_KEY?.trim();
  if (!sponsorSecret) {
    throw new Error("Missing SPONSOR_SECRET_KEY in .env.local");
  }
  const sponsor = Keypair.fromSecret(sponsorSecret);
  const server = new rpc.Server(RPC_URL);

  const wasmPath = path.resolve(
    process.cwd(),
    "../../target/wasm32v1-none/release/gift_vault.wasm"
  );
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`WASM not found at ${wasmPath}`);
  }
  const wasm = fs.readFileSync(wasmPath);
  const sha256 = crypto.createHash("sha256").update(wasm).digest();
  console.log(`Loaded WASM (${wasm.length} bytes), sha256=${sha256.toString("hex")}`);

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
    throw new Error(`Upload rejected: ${JSON.stringify(uploadSend.errorResult)}`);
  }
  const uploadResult = await server.pollTransaction(uploadSend.hash, {
    attempts: 40,
  });
  if (uploadResult.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Upload failed: status=${uploadResult.status}`);
  }
  console.log(`WASM uploaded: txHash=${uploadSend.hash} (ledger ${uploadResult.ledger})`);

  const wasmHashBuf = uploadResult.returnValue
    ? Buffer.from(scValToNative(uploadResult.returnValue) as Uint8Array)
    : sha256;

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
    throw new Error(`Deploy rejected: ${JSON.stringify(deploySend.errorResult)}`);
  }
  const deployResult = await server.pollTransaction(deploySend.hash, {
    attempts: 40,
  });
  if (
    deployResult.status !== rpc.Api.GetTransactionStatus.SUCCESS ||
    !deployResult.returnValue
  ) {
    throw new Error(`Deploy failed: status=${deployResult.status}`);
  }

  const contractId = Address.fromScVal(deployResult.returnValue).toString();
  console.log(`NEW_CONTRACT_ID=${contractId}`);
  console.log(`DEPLOY_TX_HASH=${deploySend.hash}`);
  console.log(`DEPLOY_LEDGER=${deployResult.ledger}`);
}

main().catch((err) => {
  console.error("Redeploy failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
