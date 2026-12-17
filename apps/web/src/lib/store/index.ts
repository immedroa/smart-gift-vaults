import crypto from "node:crypto";
import { getSupabaseClient } from "./supabase";

export type PaymentRequestStatus = "pending" | "consumed";

export interface VaultMetadataRecord {
  vaultId: number;
  title: string;
  occasion: string;
  senderName: string | null;
  recipientName: string | null;
  preferences: string | null;
  ownerAddress: string;
  createTxHash: string | null;
  createdAt: string;
}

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

export interface UnlockedDayRecord {
  vaultId: number;
  dayIndex: number;
  merchantSlug: string;
  amountStroops: string;
  txHash: string;
  requestId: string;
  agentReasoning: string | null;
  surprisePayload: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  vaultId: number;
  action: string;
  status: "approved" | "blocked";
  errorCode: number | null;
  errorName: string | null;
  rawError: string | null;
  txHash: string | null;
  merchantSlug: string | null;
  amountStroops: string | null;
  createdAt: string;
}

const TTL_MS = 10 * 60 * 1000;

interface InMemoryStore {
  vaultsMetadata: Map<number, VaultMetadataRecord>;
  paymentRequests: Map<string, PaymentRequestRecord>;
  unlockedDays: Map<string, UnlockedDayRecord>;
  auditLogs: AuditLogRecord[];
}

const globalMem = globalThis as unknown as {
  __giftVaultMemStore?: InMemoryStore;
};

function getMem(): InMemoryStore {
  if (!globalMem.__giftVaultMemStore) {
    globalMem.__giftVaultMemStore = {
      vaultsMetadata: new Map(),
      paymentRequests: new Map(),
      unlockedDays: new Map(),
      auditLogs: [],
    };
  }
  return globalMem.__giftVaultMemStore;
}

export async function saveVaultMetadata(input: {
  vaultId: number;
  title: string;
  occasion: string;
  senderName?: string | null;
  recipientName?: string | null;
  preferences?: string | null;
  ownerAddress: string;
  createTxHash?: string | null;
}): Promise<VaultMetadataRecord> {
  const now = new Date().toISOString();
  const record: VaultMetadataRecord = {
    vaultId: input.vaultId,
    title: input.title,
    occasion: input.occasion,
    senderName: input.senderName ?? null,
    recipientName: input.recipientName ?? null,
    preferences: input.preferences ?? null,
    ownerAddress: input.ownerAddress,
    createTxHash: input.createTxHash ?? null,
    createdAt: now,
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("vaults_metadata").upsert({
      vault_id: record.vaultId,
      title: record.title,
      occasion: record.occasion,
      sender_name: record.senderName,
      recipient_name: record.recipientName,
      preferences: record.preferences,
      owner_address: record.ownerAddress,
      create_tx_hash: record.createTxHash,
    });
    if (error) {
      throw new Error(`Supabase saveVaultMetadata error: ${error.message}`);
    }
    return record;
  }

  getMem().vaultsMetadata.set(record.vaultId, record);
  return record;
}

export async function getVaultMetadata(
  vaultId: number
): Promise<VaultMetadataRecord | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("vaults_metadata")
      .select("*")
      .eq("vault_id", vaultId)
      .maybeSingle();
    if (error) {
      throw new Error(`Supabase getVaultMetadata error: ${error.message}`);
    }
    if (!data) return null;
    return {
      vaultId: Number(data.vault_id),
      title: String(data.title),
      occasion: String(data.occasion),
      senderName: data.sender_name ? String(data.sender_name) : null,
      recipientName: data.recipient_name ? String(data.recipient_name) : null,
      preferences: data.preferences ? String(data.preferences) : null,
      ownerAddress: String(data.owner_address),
      createTxHash: data.create_tx_hash ? String(data.create_tx_hash) : null,
      createdAt: String(data.created_at),
    };
  }

  return getMem().vaultsMetadata.get(vaultId) ?? null;
}

export async function createPendingRequest(input: {
  requestId: string;
  slug: string;
  vaultId: number;
  dayIndex: number;
  merchantAddress: string;
  amountStroops: bigint;
  amountXlm: string;
}): Promise<PaymentRequestRecord> {
  const now = Date.now();
  const expiresAt = now + TTL_MS;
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
    expiresAt,
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("payment_requests").insert({
      request_id: record.requestId,
      vault_id: record.vaultId,
      day_index: record.dayIndex,
      merchant_slug: record.slug,
      merchant_address: record.merchantAddress,
      amount_stroops: record.amountStroops,
      status: "pending",
      expires_at: new Date(expiresAt).toISOString(),
    });
    if (error) {
      throw new Error(`Supabase createPendingRequest error: ${error.message}`);
    }
    return record;
  }

  getMem().paymentRequests.set(record.requestId, record);
  return record;
}

export async function getPaymentRequest(
  requestId: string
): Promise<PaymentRequestRecord | undefined> {
  const key = requestId.toLowerCase();
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("payment_requests")
      .select("*")
      .eq("request_id", key)
      .maybeSingle();
    if (error) {
      throw new Error(`Supabase getPaymentRequest error: ${error.message}`);
    }
    if (!data) return undefined;
    return {
      requestId: String(data.request_id),
      slug: String(data.merchant_slug),
      vaultId: Number(data.vault_id),
      dayIndex: Number(data.day_index),
      merchantAddress: String(data.merchant_address),
      amountStroops: String(data.amount_stroops),
      amountXlm: (Number(BigInt(data.amount_stroops)) / 10_000_000).toString(),
      status: data.status as PaymentRequestStatus,
      createdAt: new Date(data.created_at).getTime(),
      expiresAt: new Date(data.expires_at).getTime(),
      txHash: data.tx_hash ? String(data.tx_hash) : undefined,
    };
  }

  return getMem().paymentRequests.get(key);
}

export type ConsumeResult =
  | { ok: true; record: PaymentRequestRecord }
  | { ok: false; reason: "not_found" | "expired" | "already_consumed" };

export async function consumeRequestAtomically(
  requestId: string,
  txHash: string
): Promise<ConsumeResult> {
  const key = requestId.toLowerCase();
  const sb = getSupabaseClient();
  if (sb) {
    const { data: updated, error } = await sb
      .from("payment_requests")
      .update({ status: "consumed", tx_hash: txHash })
      .eq("request_id", key)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .select("*")
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase consumeRequestAtomically error: ${error.message}`);
    }

    if (updated) {
      return {
        ok: true,
        record: {
          requestId: String(updated.request_id),
          slug: String(updated.merchant_slug),
          vaultId: Number(updated.vault_id),
          dayIndex: Number(updated.day_index),
          merchantAddress: String(updated.merchant_address),
          amountStroops: String(updated.amount_stroops),
          amountXlm: (
            Number(BigInt(updated.amount_stroops)) / 10_000_000
          ).toString(),
          status: "consumed",
          createdAt: new Date(updated.created_at).getTime(),
          expiresAt: new Date(updated.expires_at).getTime(),
          txHash,
        },
      };
    }

    const existing = await getPaymentRequest(key);
    if (!existing) return { ok: false, reason: "not_found" };
    if (existing.status === "consumed") return { ok: false, reason: "already_consumed" };
    return { ok: false, reason: "expired" };
  }

  const store = getMem().paymentRequests;
  const existing = store.get(key);
  if (!existing) return { ok: false, reason: "not_found" };
  if (existing.status === "consumed") return { ok: false, reason: "already_consumed" };
  if (Date.now() > existing.expiresAt) return { ok: false, reason: "expired" };

  existing.status = "consumed";
  existing.txHash = txHash;
  store.set(key, existing);
  return { ok: true, record: existing };
}

export async function saveUnlockedDay(input: {
  vaultId: number;
  dayIndex: number;
  merchantSlug: string;
  amountStroops: string;
  txHash: string;
  requestId: string;
  agentReasoning?: string | null;
  surprisePayload: Record<string, unknown>;
}): Promise<UnlockedDayRecord> {
  const now = new Date().toISOString();
  const record: UnlockedDayRecord = {
    vaultId: input.vaultId,
    dayIndex: input.dayIndex,
    merchantSlug: input.merchantSlug,
    amountStroops: input.amountStroops,
    txHash: input.txHash,
    requestId: input.requestId,
    agentReasoning: input.agentReasoning ?? null,
    surprisePayload: input.surprisePayload,
    createdAt: now,
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("unlocked_days").upsert({
      vault_id: record.vaultId,
      day_index: record.dayIndex,
      merchant_slug: record.merchantSlug,
      amount_stroops: record.amountStroops,
      tx_hash: record.txHash,
      request_id: record.requestId,
      agent_reasoning: record.agentReasoning,
      surprise_payload: record.surprisePayload,
    });
    if (error) {
      throw new Error(`Supabase saveUnlockedDay error: ${error.message}`);
    }
    return record;
  }

  getMem().unlockedDays.set(`${record.vaultId}:${record.dayIndex}`, record);
  return record;
}

export async function getUnlockedDays(
  vaultId: number
): Promise<UnlockedDayRecord[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("unlocked_days")
      .select("*")
      .eq("vault_id", vaultId)
      .order("day_index", { ascending: true });
    if (error) {
      throw new Error(`Supabase getUnlockedDays error: ${error.message}`);
    }
    return (data ?? []).map((row) => ({
      vaultId: Number(row.vault_id),
      dayIndex: Number(row.day_index),
      merchantSlug: String(row.merchant_slug),
      amountStroops: String(row.amount_stroops),
      txHash: String(row.tx_hash),
      requestId: String(row.request_id),
      agentReasoning: row.agent_reasoning ? String(row.agent_reasoning) : null,
      surprisePayload: (row.surprise_payload ?? {}) as Record<string, unknown>,
      createdAt: String(row.created_at),
    }));
  }

  const out: UnlockedDayRecord[] = [];
  for (const item of getMem().unlockedDays.values()) {
    if (item.vaultId === vaultId) {
      out.push(item);
    }
  }
  return out.sort((a, b) => a.dayIndex - b.dayIndex);
}

export async function addAuditLog(input: {
  vaultId: number;
  action: string;
  status: "approved" | "blocked";
  errorCode?: number | null;
  errorName?: string | null;
  rawError?: string | null;
  txHash?: string | null;
  merchantSlug?: string | null;
  amountStroops?: string | null;
}): Promise<AuditLogRecord> {
  const record: AuditLogRecord = {
    id: crypto.randomUUID(),
    vaultId: input.vaultId,
    action: input.action,
    status: input.status,
    errorCode: input.errorCode ?? null,
    errorName: input.errorName ?? null,
    rawError: input.rawError ?? null,
    txHash: input.txHash ?? null,
    merchantSlug: input.merchantSlug ?? null,
    amountStroops: input.amountStroops ?? null,
    createdAt: new Date().toISOString(),
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("audit_logs")
      .insert({
        vault_id: record.vaultId,
        action: record.action,
        status: record.status,
        error_code: record.errorCode,
        error_name: record.errorName,
        raw_error: record.rawError,
        tx_hash: record.txHash,
        merchant_slug: record.merchantSlug,
        amount_stroops: record.amountStroops,
      })
      .select("*")
      .single();
    if (error) {
      throw new Error(`Supabase addAuditLog error: ${error.message}`);
    }
    return {
      ...record,
      id: String(data.id),
      createdAt: String(data.created_at),
    };
  }

  getMem().auditLogs.unshift(record);
  return record;
}

export async function getAuditLogs(vaultId: number): Promise<AuditLogRecord[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("audit_logs")
      .select("*")
      .eq("vault_id", vaultId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      throw new Error(`Supabase getAuditLogs error: ${error.message}`);
    }
    return (data ?? []).map((row) => ({
      id: String(row.id),
      vaultId: Number(row.vault_id),
      action: String(row.action),
      status: row.status as "approved" | "blocked",
      errorCode: row.error_code !== null ? Number(row.error_code) : null,
      errorName: row.error_name ? String(row.error_name) : null,
      rawError: row.raw_error ? String(row.raw_error) : null,
      txHash: row.tx_hash ? String(row.tx_hash) : null,
      merchantSlug: row.merchant_slug ? String(row.merchant_slug) : null,
      amountStroops: row.amount_stroops ? String(row.amount_stroops) : null,
      createdAt: String(row.created_at),
    }));
  }

  return getMem().auditLogs.filter((l) => l.vaultId === vaultId);
}
