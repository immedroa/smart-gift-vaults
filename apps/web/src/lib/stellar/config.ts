import { Keypair, Networks, rpc } from "@stellar/stellar-sdk";

export const STROOPS_PER_XLM = 10_000_000n;
export const NETWORK_PASSPHRASE = Networks.TESTNET;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value.trim();
}

export function getStellarConfig() {
  return {
    network: process.env.STELLAR_NETWORK?.trim() || "testnet",
    rpcUrl: process.env.STELLAR_RPC_URL?.trim() || "https://soroban-testnet.stellar.org",
    contractId: requireEnv("GIFT_VAULT_CONTRACT_ID"),
    xlmSacId: requireEnv("XLM_SAC_ID"),
    sponsorPublicKey: requireEnv("SPONSOR_PUBLIC_KEY"),
    agentPublicKey: requireEnv("AGENT_PUBLIC_KEY"),
    merchantAddresses: {
      coffee: requireEnv("MERCHANT_COFFEE_PUBLIC_KEY"),
      poem: requireEnv("MERCHANT_POEM_PUBLIC_KEY"),
      luxury: requireEnv("MERCHANT_LUXURY_PUBLIC_KEY"),
      shady: requireEnv("MERCHANT_SHADY_PUBLIC_KEY"),
    },
  };
}

export function getSponsorKeypair(): Keypair {
  return Keypair.fromSecret(requireEnv("SPONSOR_SECRET_KEY"));
}

export function getAgentKeypair(): Keypair {
  return Keypair.fromSecret(requireEnv("AGENT_SECRET_KEY"));
}

export function getRpcServer(): rpc.Server {
  const rpcUrl =
    process.env.STELLAR_RPC_URL?.trim() || "https://soroban-testnet.stellar.org";
  return new rpc.Server(rpcUrl);
}

export function xlmToStroops(xlm: number | string | bigint): bigint {
  if (typeof xlm === "bigint") {
    return xlm * STROOPS_PER_XLM;
  }
  const str = String(xlm).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Invalid XLM amount: ${xlm}`);
  }
  const [whole, frac = ""] = str.split(".");
  if (frac.length > 7) {
    throw new Error(`XLM amount has more than 7 decimal places: ${xlm}`);
  }
  const paddedFrac = frac.padEnd(7, "0");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(paddedFrac);
}

export function stroopsToXlm(stroops: bigint | number | string): string {
  const val = BigInt(stroops);
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const whole = abs / STROOPS_PER_XLM;
  const frac = abs % STROOPS_PER_XLM;
  if (frac === 0n) {
    return `${negative ? "-" : ""}${whole.toString()}`;
  }
  const fracStr = frac.toString().padStart(7, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole.toString()}.${fracStr}`;
}

export function getExplorerTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function getExplorerContractUrl(contractId: string): string {
  return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
}

export function getPublicContractInfo() {
  const cfg = getStellarConfig();
  return {
    network: cfg.network,
    rpcUrl: cfg.rpcUrl,
    contractId: cfg.contractId,
    xlmSacId: cfg.xlmSacId,
    agentPublicKey: cfg.agentPublicKey,
    merchantAddresses: cfg.merchantAddresses,
    explorerContractUrl: getExplorerContractUrl(cfg.contractId),
  };
}
