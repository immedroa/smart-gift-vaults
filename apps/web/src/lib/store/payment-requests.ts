export type PaymentRequestStatus = "pending" | "consumed";

export interface PaymentRequestRecord {
  requestId: string;
  slug: string;
  vaultId: number;
  dayIndex: number;
  merchantAddress: string;
  amountStroops: string;
  amountXlm: string;
  status: PaymentRequestStatus;
  createdAt: number;
  expiresAt: number;
  txHash?: string;
}

const TTL_MS = 10 * 60 * 1000; // 10 minutes

const globalStore = globalThis as unknown as {
  __giftVaultPaymentRequests?: Map<string, PaymentRequestRecord>;
};

function getStore(): Map<string, PaymentRequestRecord> {
  if (!globalStore.__giftVaultPaymentRequests) {
    globalStore.__giftVaultPaymentRequests = new Map();
  }
  return globalStore.__giftVaultPaymentRequests;
}

export function createPendingRequest(input: {
  requestId: string;
  slug: string;
  vaultId: number;
  dayIndex: number;
  merchantAddress: string;
  amountStroops: bigint;
  amountXlm: string;
}): PaymentRequestRecord {
  const now = Date.now();
  const record: PaymentRequestRecord = {
    requestId: input.requestId.toLowerCase(),
    slug: input.slug,
    vaultId: input.vaultId,
    dayIndex: input.dayIndex,
    merchantAddress: input.merchantAddress,
    amountStroops: input.amountStroops.toString(),
    amountXlm: input.amountXlm,
    status: "pending",
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
  getStore().set(record.requestId, record);
  return record;
}

export function getPaymentRequest(requestId: string): PaymentRequestRecord | undefined {
  return getStore().get(requestId.toLowerCase());
}

export type ConsumeResult =
  | { ok: true; record: PaymentRequestRecord }
  | { ok: false; reason: "not_found" | "expired" | "already_consumed" };

export function consumeRequestAtomically(
  requestId: string,
  txHash: string
): ConsumeResult {
  const store = getStore();
  const key = requestId.toLowerCase();
  const existing = store.get(key);
  if (!existing) {
    return { ok: false, reason: "not_found" };
  }
  if (existing.status === "consumed") {
    return { ok: false, reason: "already_consumed" };
  }
  if (Date.now() > existing.expiresAt) {
    return { ok: false, reason: "expired" };
  }

  existing.status = "consumed";
  existing.txHash = txHash;
  store.set(key, existing);
  return { ok: true, record: existing };
}
