export const VAULT_ERROR_MAP: Record<number, string> = {
  1: "VaultNotFound",
  2: "VaultPaused",
  3: "InvalidConfig",
  4: "InvalidDayIndex",
  5: "DayLocked",
  6: "DayAlreadyClaimed",
  7: "InvalidAmount",
  8: "ExceedsDailyLimit",
  9: "InsufficientBalance",
  10: "MerchantNotWhitelisted",
  11: "RequestAlreadyUsed",
  12: "ArithmeticOverflow",
  13: "InvalidFeeBps",
};

export interface ParsedSorobanError {
  errorCode: number | null;
  errorName: string;
  rawSimulationError: string;
}

export function parseSorobanError(
  rawError: string,
  vaultContractId?: string
): ParsedSorobanError {
  const match = rawError.match(/Error\(Contract,\s*#(\d+)\)/i);
  if (match) {
    const code = Number(match[1]);
    if (code === 13) {
      const mentionsTrustlineOrSac =
        /trustline|missing.*entry.*account|CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA/i.test(
          rawError
        );
      const mentionsOtherContractTransfer =
        Boolean(vaultContractId) &&
        !rawError.includes(vaultContractId!) &&
        /transfer/i.test(rawError);

      if (mentionsTrustlineOrSac || mentionsOtherContractTransfer) {
        return {
          errorCode: 13,
          errorName: "MissingUsdcTrustline",
          rawSimulationError: `Missing Testnet USDC trustline on owner, merchant, or treasury account. Add a Circle Testnet USDC trustline or use XLM. (${rawError})`,
        };
      }
    }

    return {
      errorCode: code,
      errorName: VAULT_ERROR_MAP[code] ?? `UnknownContractError(#${code})`,
      rawSimulationError: rawError,
    };
  }

  return {
    errorCode: null,
    errorName: "SimulationFailed",
    rawSimulationError: rawError,
  };
}
