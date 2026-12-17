import "server-only";
import { Keypair, Networks, rpc } from "@stellar/stellar-sdk";
export { STROOPS_PER_XLM, xlmToStroops, stroopsToXlm } from "./format";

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
