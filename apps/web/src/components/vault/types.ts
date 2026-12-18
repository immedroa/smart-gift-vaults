export interface VaultOnChainState {
  vaultId: number;
  owner: string;
  agent: string;
  token: string;
  assetSymbol?: "XLM" | "USDC";
  treasury?: string;
  feeBps?: number;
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

export interface VaultMetadata {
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

export interface UnlockedDayItem {
  vaultId: number;
  dayIndex: number;
  merchantSlug: string;
  amountStroops: string;
  txHash: string;
  requestId: string;
  agentReasoning: string | null;
  surprisePayload: {
    type?: string;
    title?: string;
    content?: string;
    voucherCode?: string;
    generatedBy?: string;
  };
  createdAt: string;
}

export interface AuditLogItem {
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

export interface OnChainRpcEvent {
  id: string;
  ledger: number;
  ledgerClosedAt: string;
  txHash: string;
  vaultId: number;
  dayIndex: number;
  token?: string;
  assetSymbol?: "XLM" | "USDC";
  merchant: string;
  treasury?: string;
  grossAmountStroops?: string;
  grossAmount?: string;
  merchantAmountStroops?: string;
  merchantAmount?: string;
  feeAmountStroops?: string;
  feeAmount?: string;
  amountStroops: string;
  amountXlm: string;
  requestIdHex: string;
  remainingBalanceStroops: string;
}

export interface OnChainEventsResponse {
  events: OnChainRpcEvent[];
  totalGrossVolume: string;
  totalMerchantPayout: string;
  totalProtocolRevenue: string;
}

export interface VaultBundle {
  vault: VaultOnChainState;
  metadata: VaultMetadata | null;
  unlockedDays: UnlockedDayItem[];
  auditLogs: AuditLogItem[];
  merchants: Array<{
    slug: string;
    name: string;
    description: string;
    amountXlm: string;
    amountStroops: string;
    address: string;
  }>;
  contractInfo: {
    network: string;
    rpcUrl: string;
    contractId: string;
    xlmSacId: string;
    usdcSacId?: string;
    treasuryAddress?: string;
    defaultFeeBps?: number;
    agentPublicKey: string;
    explorerContractUrl: string;
  };
}
