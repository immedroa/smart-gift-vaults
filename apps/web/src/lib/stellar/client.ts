import {
  Address,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  NETWORK_PASSPHRASE,
  getAgentKeypair,
  getRpcServer,
  getSponsorKeypair,
  getStellarConfig,
  stroopsToXlm,
} from "./config";
import { parseSorobanError } from "./errors";

export interface VaultState {
  vaultId: number;
  owner: string;
  agent: string;
  token: string;
  dailyLimitStroops: string;
  dailyLimitXlm: string;
  remainingBalanceStroops: string;
  remainingBalanceXlm: string;
  totalDays: number;
  startTimestamp: number;
  claimedMask: number;
  whitelist: string[];
  paused: boolean;
}

export interface CreateVaultParams {
  owner?: string;
  agent?: string;
  token?: string;
  initialDepositStroops: bigint;
  dailyLimitStroops: bigint;
  totalDays: number;
  startTimestamp: number;
  whitelist: string[];
  unsignedOnly?: boolean;
}

export type CreateVaultResult =
  | { unsignedOnly: true; xdr: string }
  | { unsignedOnly: false; vaultId: number; txHash: string; ledger: number };

export interface UnlockDayParams {
  vaultId: number;
  dayIndex: number;
  merchantAddress: string;
  amountStroops: bigint;
  requestIdHex: string;
}

export type UnlockDayResult =
  | {
      ok: true;
      txHash: string;
      ledger: number;
      events: unknown[];
    }
  | {
      ok: false;
      errorCode: number | null;
      errorName: string;
      rawSimulationError: string;
    };

export interface VerifyDayUnlockedExpected {
  vaultId: number;
  dayIndex: number;
  merchantAddress: string;
  amountStroops: bigint;
  requestIdHex: string;
}

export type VerifyDayUnlockedResult =
  | {
      verified: true;
      ledger: number;
      event: {
        contractId: string;
        vaultId: number;
        dayIndex: number;
        merchant: string;
        amountStroops: string;
        requestIdHex: string;
        remainingBalanceStroops: string;
      };
    }
  | {
      verified: false;
      reason: string;
    };

async function pollTransaction(
  server: rpc.Server,
  txHash: string,
  maxAttempts = 40,
  intervalMs = 1500
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await server.getTransaction(txHash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return res;
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${txHash} failed on-chain`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for transaction ${txHash}`);
}

function serializeForJson(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return Buffer.from(value).toString("hex");
  }
  if (Array.isArray(value)) {
    return value.map(serializeForJson);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeForJson(v);
    }
    return out;
  }
  return value;
}

function decodeContractEvent(event: xdr.ContractEvent) {
  const contractIdVal = event.contractId;
  const contractId = contractIdVal
    ? StrKey.encodeContract(Buffer.from(contractIdVal.toBytes()))
    : "";
  const v0 = event.body.v0;
  const topics = v0.topics.map((t: xdr.ScVal) => scValToNative(t));
  const data = scValToNative(v0.data);
  return { contractId, topics, data };
}

export async function createVaultOnChain(
  params: CreateVaultParams
): Promise<CreateVaultResult> {
  const config = getStellarConfig();
  const server = getRpcServer();
  const sponsor = getSponsorKeypair();

  const owner = params.owner ?? config.sponsorPublicKey;
  const agent = params.agent ?? config.agentPublicKey;
  const token = params.token ?? config.xlmSacId;

  const sourceAccount = await server.getAccount(owner);
  const contract = new Contract(config.contractId);

  const op = contract.call(
    "create_vault",
    new Address(owner).toScVal(),
    new Address(agent).toScVal(),
    new Address(token).toScVal(),
    nativeToScVal(params.initialDepositStroops, { type: "i128" }),
    nativeToScVal(params.dailyLimitStroops, { type: "i128" }),
    nativeToScVal(params.totalDays, { type: "u32" }),
    nativeToScVal(BigInt(params.startTimestamp), { type: "u64" }),
    xdr.ScVal.scvVec(params.whitelist.map((addr) => new Address(addr).toScVal()))
  );

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const parsed = parseSorobanError(sim.error);
    throw new Error(
      `create_vault simulation failed (${parsed.errorName}): ${parsed.rawSimulationError}`
    );
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  if (params.unsignedOnly) {
    return { unsignedOnly: true, xdr: assembled.toXDR() };
  }

  assembled.sign(sponsor);
  const sendRes = await server.sendTransaction(assembled);
  if (sendRes.status === "ERROR") {
    throw new Error(`create_vault sendTransaction failed: ${JSON.stringify(sendRes.errorResult)}`);
  }

  const txRes = await pollTransaction(server, sendRes.hash);
  if (!txRes.returnValue) {
    throw new Error("create_vault succeeded but returned no vault_id");
  }

  const vaultId = Number(scValToNative(txRes.returnValue));
  return {
    unsignedOnly: false,
    vaultId,
    txHash: sendRes.hash,
    ledger: txRes.ledger,
  };
}

export async function unlockDayAndPayOnChain(
  params: UnlockDayParams
): Promise<UnlockDayResult> {
  const config = getStellarConfig();
  const server = getRpcServer();
  const agent = getAgentKeypair();

  const requestIdBytes = Buffer.from(params.requestIdHex, "hex");
  if (requestIdBytes.length !== 32) {
    throw new Error(`Invalid requestIdHex length: expected 32 bytes, got ${requestIdBytes.length}`);
  }

  const agentAccount = await server.getAccount(agent.publicKey());
  const contract = new Contract(config.contractId);

  const op = contract.call(
    "unlock_day_and_pay",
    nativeToScVal(BigInt(params.vaultId), { type: "u64" }),
    nativeToScVal(params.dayIndex, { type: "u32" }),
    new Address(params.merchantAddress).toScVal(),
    nativeToScVal(params.amountStroops, { type: "i128" }),
    nativeToScVal(requestIdBytes, { type: "bytes" })
  );

  const tx = new TransactionBuilder(agentAccount, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(60)
    .build();

  // Always simulate first before signing or spending fees
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const parsed = parseSorobanError(sim.error);
    return {
      ok: false,
      errorCode: parsed.errorCode,
      errorName: parsed.errorName,
      rawSimulationError: parsed.rawSimulationError,
    };
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  assembled.sign(agent);

  const sendRes = await server.sendTransaction(assembled);
  if (sendRes.status === "ERROR") {
    throw new Error(
      `unlock_day_and_pay sendTransaction failed: ${JSON.stringify(sendRes.errorResult)}`
    );
  }

  const txRes = await pollTransaction(server, sendRes.hash);
  const decodedEvents = (txRes.events?.contractEventsXdr ?? [])
    .flat()
    .map((ev) => serializeForJson(decodeContractEvent(ev)));

  return {
    ok: true,
    txHash: sendRes.hash,
    ledger: txRes.ledger,
    events: decodedEvents,
  };
}

export async function verifyDayUnlockedTx(
  txHash: string,
  expected: VerifyDayUnlockedExpected
): Promise<VerifyDayUnlockedResult> {
  const config = getStellarConfig();
  const server = getRpcServer();

  let txRes: rpc.Api.GetTransactionResponse;
  try {
    txRes = await server.getTransaction(txHash);
  } catch (err) {
    return {
      verified: false,
      reason: `RPC getTransaction error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (txRes.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    return {
      verified: false,
      reason: `Transaction status is ${txRes.status}, expected SUCCESS`,
    };
  }

  const contractEvents = (txRes.events?.contractEventsXdr ?? []).flat();
  for (const rawEvent of contractEvents) {
    const decoded = decodeContractEvent(rawEvent);
    if (decoded.contractId !== config.contractId) {
      continue;
    }

    const topic0 = String(decoded.topics[0] ?? "").toLowerCase();
    if (topic0 !== "day_unlocked" && topic0 !== "dayunlocked") {
      continue;
    }

    const eventVaultId = Number(decoded.topics[1]);
    const data = (decoded.data ?? {}) as Record<string, unknown>;
    const eventDayIndex = Number(data.day_index);
    const eventMerchant = String(data.merchant ?? "");
    const eventAmount = BigInt(data.amount as string | number | bigint);
    const eventReqBytes = data.request_id as Uint8Array | Buffer | undefined;
    const eventReqHex = eventReqBytes
      ? Buffer.from(eventReqBytes).toString("hex").toLowerCase()
      : "";
    const eventRemaining = BigInt((data.remaining_balance ?? 0) as string | number | bigint);

    if (
      eventVaultId === expected.vaultId &&
      eventDayIndex === expected.dayIndex &&
      eventMerchant === expected.merchantAddress &&
      eventAmount === expected.amountStroops &&
      eventReqHex === expected.requestIdHex.toLowerCase()
    ) {
      return {
        verified: true,
        ledger: txRes.ledger,
        event: {
          contractId: decoded.contractId,
          vaultId: eventVaultId,
          dayIndex: eventDayIndex,
          merchant: eventMerchant,
          amountStroops: eventAmount.toString(),
          requestIdHex: eventReqHex,
          remainingBalanceStroops: eventRemaining.toString(),
        },
      };
    }
  }

  return {
    verified: false,
    reason:
      "No matching DayUnlocked event from GIFT_VAULT_CONTRACT_ID found in transaction",
  };
}

export async function getVaultOnChain(vaultId: number): Promise<VaultState> {
  const config = getStellarConfig();
  const server = getRpcServer();
  const sourceAccount = await server.getAccount(config.sponsorPublicKey);
  const contract = new Contract(config.contractId);

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call("get_vault", nativeToScVal(BigInt(vaultId), { type: "u64" }))
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const parsed = parseSorobanError(sim.error);
    throw new Error(`get_vault failed (${parsed.errorName}): ${parsed.rawSimulationError}`);
  }

  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error("get_vault simulation returned no result");
  }

  const raw = scValToNative(sim.result.retval) as Record<string, unknown>;
  const dailyLimitStroops = BigInt(raw.daily_limit as string | number | bigint);
  const remainingBalanceStroops = BigInt(
    raw.remaining_balance as string | number | bigint
  );

  return {
    vaultId,
    owner: String(raw.owner),
    agent: String(raw.agent),
    token: String(raw.token),
    dailyLimitStroops: dailyLimitStroops.toString(),
    dailyLimitXlm: stroopsToXlm(dailyLimitStroops),
    remainingBalanceStroops: remainingBalanceStroops.toString(),
    remainingBalanceXlm: stroopsToXlm(remainingBalanceStroops),
    totalDays: Number(raw.total_days),
    startTimestamp: Number(raw.start_timestamp),
    claimedMask: Number(raw.claimed_mask),
    whitelist: Array.isArray(raw.whitelist) ? raw.whitelist.map(String) : [],
    paused: Boolean(raw.paused),
  };
}

export async function submitSignedTxXdr(signedXdr: string): Promise<{
  txHash: string;
  ledger: number;
  returnValue: unknown;
  events: ReturnType<typeof decodeContractEvent>[];
}> {
  const server = getRpcServer();
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  const sendRes = await server.sendTransaction(tx);
  if (sendRes.status === "ERROR") {
    throw new Error(
      `sendTransaction failed: ${JSON.stringify(sendRes.errorResult)}`
    );
  }
  const txRes = await pollTransaction(server, sendRes.hash);
  const events = (txRes.events?.contractEventsXdr ?? [])
    .flat()
    .map((ev) => decodeContractEvent(ev));

  return {
    txHash: sendRes.hash,
    ledger: txRes.ledger,
    returnValue: txRes.returnValue ? scValToNative(txRes.returnValue) : null,
    events,
  };
}

export async function prepareAdminTxOnChain(params: {
  vaultId: number;
  ownerAddress: string;
  action: "set_paused" | "withdraw_remaining";
  paused?: boolean;
}): Promise<{ xdr: string }> {
  const config = getStellarConfig();
  const server = getRpcServer();
  const sourceAccount = await server.getAccount(params.ownerAddress);
  const contract = new Contract(config.contractId);

  const op =
    params.action === "set_paused"
      ? contract.call(
          "set_paused",
          nativeToScVal(BigInt(params.vaultId), { type: "u64" }),
          nativeToScVal(Boolean(params.paused), { type: "bool" })
        )
      : contract.call(
          "withdraw_remaining",
          nativeToScVal(BigInt(params.vaultId), { type: "u64" })
        );

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const parsed = parseSorobanError(sim.error);
    throw new Error(
      `${params.action} simulation failed (${parsed.errorName}): ${parsed.rawSimulationError}`
    );
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  return { xdr: assembled.toXDR() };
}

export interface OnChainDayUnlockedEvent {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  txHash: string;
  vaultId: number;
  dayIndex: number;
  merchant: string;
  amountStroops: string;
  amountXlm: string;
  requestIdHex: string;
  remainingBalanceStroops: string;
}

export async function getVaultEventsOnChain(
  vaultId: number,
  cursor?: string
): Promise<{
  events: OnChainDayUnlockedEvent[];
  cursor: string;
  latestLedger: number;
}> {
  const config = getStellarConfig();
  const server = getRpcServer();

  const filter: rpc.Api.EventFilter = {
    type: "contract",
    contractIds: [config.contractId],
  };

  let res: rpc.Api.GetEventsResponse;
  if (cursor) {
    res = await server.getEvents({
      filters: [filter],
      cursor,
      limit: 100,
    });
  } else {
    const health = await server.getHealth();
    const startLedger = Math.max(
      health.oldestLedger,
      health.latestLedger - 15000
    );
    res = await server.getEvents({
      filters: [filter],
      startLedger,
      limit: 100,
    });
  }

  const events: OnChainDayUnlockedEvent[] = [];
  for (const ev of res.events) {
    const topics = ev.topic.map((t) => scValToNative(t));
    const topic0 = String(topics[0] ?? "").toLowerCase();
    if (topic0 !== "day_unlocked" && topic0 !== "dayunlocked") {
      continue;
    }
    const evVaultId = Number(topics[1]);
    if (evVaultId !== vaultId) {
      continue;
    }

    const data = (scValToNative(ev.value) ?? {}) as Record<string, unknown>;
    const amountStroops = BigInt(
      (data.amount ?? 0) as string | number | bigint
    );
    const remainingStroops = BigInt(
      (data.remaining_balance ?? 0) as string | number | bigint
    );
    const reqBytes = data.request_id as Uint8Array | Buffer | undefined;

    events.push({
      id: ev.id,
      ledger: ev.ledger,
      ledgerClosedAt: ev.ledgerClosedAt,
      txHash: ev.txHash,
      vaultId: evVaultId,
      dayIndex: Number(data.day_index ?? 0),
      merchant: String(data.merchant ?? ""),
      amountStroops: amountStroops.toString(),
      amountXlm: stroopsToXlm(amountStroops),
      requestIdHex: reqBytes ? Buffer.from(reqBytes).toString("hex") : "",
      remainingBalanceStroops: remainingStroops.toString(),
    });
  }

  return {
    events,
    cursor: res.cursor,
    latestLedger: res.latestLedger,
  };
}
