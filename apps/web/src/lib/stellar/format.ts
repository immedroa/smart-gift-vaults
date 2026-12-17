export const STROOPS_PER_XLM = 10_000_000n;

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
