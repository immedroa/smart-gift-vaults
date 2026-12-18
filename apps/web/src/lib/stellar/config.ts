import "server-only";
import { Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import {
  DEFAULT_FEE_BPS,
  DEFAULT_USDC_SAC_ID,
  DEFAULT_XLM_SAC_ID,
  MAX_FEE_BPS,
  getSupportedAssets,
} from "./assets";
export { STROOPS_PER_XLM, xlmToStroops, stroopsToXlm } from "./format";

export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const DEFAULT_TREASURY_ADDRESS =
  "GCNKG3TOB4VJZ3JASTENQIPO4NPTCLAYVORQHW4AUFFCL3LFLGIBQTAC";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value.trim();
}

export function getStellarConfig() {
  const contractId =
    process.env.NEXT_PUBLIC_CONTRACT_ID?.trim() ||
    requireEnv("GIFT_VAULT_CONTRACT_ID");
  const xlmSacId =
    process.env.NEXT_PUBLIC_XLM_SAC_ID?.trim() ||
    process.env.XLM_SAC_ID?.trim() ||
    DEFAULT_XLM_SAC_ID;
  const usdcSacId =
    process.env.NEXT_PUBLIC_USDC_SAC_ID?.trim() || DEFAULT_USDC_SAC_ID;
  const treasuryAddress =
    process.env.NEXT_PUBLIC_TREASURY_ADDRESS?.trim() ||
    DEFAULT_TREASURY_ADDRESS;

  const rawFeeBps = process.env.NEXT_PUBLIC_DEFAULT_FEE_BPS?.trim();
  const defaultFeeBps = rawFeeBps ? Number(rawFeeBps) : DEFAULT_FEE_BPS;
  if (
    !Number.isInteger(defaultFeeBps) ||
    defaultFeeBps < 0 ||
    defaultFeeBps > MAX_FEE_BPS
  ) {
    throw new Error(
      `Invalid NEXT_PUBLIC_DEFAULT_FEE_BPS: ${rawFeeBps}. Must be 0..=${MAX_FEE_BPS}.`
    );
  }

  return {
    network: process.env.STELLAR_NETWORK?.trim() || "testnet",
    rpcUrl:
      process.env.STELLAR_RPC_URL?.trim() ||
      "https://soroban-testnet.stellar.org",
    contractId,
    xlmSacId,
    usdcSacId,
    treasuryAddress,
    defaultFeeBps,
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
    usdcSacId: cfg.usdcSacId,
    treasuryAddress: cfg.treasuryAddress,
    defaultFeeBps: cfg.defaultFeeBps,
    supportedAssets: getSupportedAssets(),
    agentPublicKey: cfg.agentPublicKey,
    merchantAddresses: cfg.merchantAddresses,
    explorerContractUrl: getExplorerContractUrl(cfg.contractId),
  };
}
