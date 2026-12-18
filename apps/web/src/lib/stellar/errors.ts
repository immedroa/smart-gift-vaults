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

export function parseSorobanError(rawError: string): ParsedSorobanError {
  const match = rawError.match(/Error\(Contract,\s*#(\d+)\)/i);
  if (match) {
    const code = Number(match[1]);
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
