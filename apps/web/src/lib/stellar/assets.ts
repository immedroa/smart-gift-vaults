export type AssetSymbol = "XLM" | "USDC";

export const MAX_FEE_BPS = 500;
export const BPS_DENOMINATOR = 10_000n;
export const DEFAULT_FEE_BPS = 100;

export const DEFAULT_XLM_SAC_ID =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
export const DEFAULT_USDC_SAC_ID =
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const USDC_TESTNET_ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export interface AssetDefinition {
  symbol: AssetSymbol;
  name: string;
  sacId: string;
  decimals: number;
  issuer: string | null;
  requiresTrustline: boolean;
}

export function getSupportedAssets(): AssetDefinition[] {
  const xlmSacId =
    process.env.NEXT_PUBLIC_XLM_SAC_ID?.trim() ||
    process.env.XLM_SAC_ID?.trim() ||
    DEFAULT_XLM_SAC_ID;
  const usdcSacId =
    process.env.NEXT_PUBLIC_USDC_SAC_ID?.trim() || DEFAULT_USDC_SAC_ID;

  return [
    {
      symbol: "XLM",
      name: "Stellar Lumens (Native SAC)",
      sacId: xlmSacId,
      decimals: 7,
      issuer: null,
      requiresTrustline: false,
    },
    {
      symbol: "USDC",
      name: "USD Coin (Testnet SAC)",
      sacId: usdcSacId,
      decimals: 7,
      issuer: USDC_TESTNET_ISSUER,
      requiresTrustline: true,
    },
  ];
}

export function getAssetBySymbol(symbol: AssetSymbol): AssetDefinition {
  const found = getSupportedAssets().find((a) => a.symbol === symbol);
  if (!found) {
    throw new Error(`Unsupported asset symbol: ${symbol}`);
  }
  return found;
}

export function getAssetBySacId(sacId: string): AssetDefinition | null {
  return getSupportedAssets().find((a) => a.sacId === sacId) ?? null;
}

export function isAllowedSacId(sacId: string): boolean {
  return getAssetBySacId(sacId) !== null;
}

export function computeFeeSplit(
  grossStroops: bigint,
  feeBps: number
): {
  grossStroops: bigint;
  feeStroops: bigint;
  merchantStroops: bigint;
} {
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > MAX_FEE_BPS) {
    throw new Error(`Invalid feeBps: ${feeBps}. Must be between 0 and ${MAX_FEE_BPS}.`);
  }
  const feeStroops = (grossStroops * BigInt(feeBps)) / BPS_DENOMINATOR;
  const merchantStroops = grossStroops - feeStroops;
  return { grossStroops, feeStroops, merchantStroops };
}
