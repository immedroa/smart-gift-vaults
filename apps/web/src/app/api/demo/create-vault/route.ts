import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  createVaultOnChain,
  getExplorerTxUrl,
  getStellarConfig,
  getVaultOnChain,
  getXlmSacBalance,
  xlmToStroops,
} from "@/lib/stellar";
import { addAuditLog, saveVaultMetadata } from "@/lib/store";
import { VAULT_PROFILES, normalizeVaultProfile } from "@/lib/vaults/profiles";

export const maxDuration = 60;

const SECONDS_PER_DAY = 86_400;

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(request, {
      key: "demo-create",
      limit: 5,
      windowMs: 15 * 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: "RateLimited",
          message: `Too many demo vaults created from this IP. Retry in ${rl.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    let body: { vaultProfile?: string } = {};
    try {
      body = (await request.json()) as { vaultProfile?: string };
    } catch {
      body = {};
    }
    const profileKey = normalizeVaultProfile(body.vaultProfile);
    const profile = VAULT_PROFILES[profileKey];

    const config = getStellarConfig();
    const sponsorBalance = await getXlmSacBalance(config.sponsorPublicKey);
    if (sponsorBalance < xlmToStroops("485")) {
      return NextResponse.json(
        {
          error: "SponsorLowBalance",
          message:
            "Testnet demo sponsor wallet is low on XLM and needs a Friendbot top-up. Use 'Create My Vault with Wallet' instead.",
        },
        { status: 503 }
      );
    }
    // Set start_timestamp 2 days in the past so day_index 0, 1, and 2 are immediately unlocked,
    // while day_index 3..11 enforce DayLocked on-chain.
    const startTimestamp = Math.floor(Date.now() / 1000) - 2 * SECONDS_PER_DAY;
    const initialDepositStroops = xlmToStroops("480");

    const result = await createVaultOnChain({
      owner: config.sponsorPublicKey,
      agent: config.agentPublicKey,
      token: config.xlmSacId,
      assetSymbol: "XLM",
      treasury: config.treasuryAddress,
      feeBps: config.defaultFeeBps,
      initialDepositStroops,
      dailyLimitStroops: xlmToStroops("40"),
      totalDays: 12,
      startTimestamp,
      // Deliberately omit merchantAddresses.shady to enforce whitelist on-chain
      whitelist: [
        config.merchantAddresses.coffee,
        config.merchantAddresses.poem,
        config.merchantAddresses.luxury,
      ],
    });

    if (result.unsignedOnly) {
      throw new Error("Expected signed transaction for demo vault");
    }

    await saveVaultMetadata({
      vaultId: result.vaultId,
      title: profile.demoTitle,
      occasion: profile.occasion,
      senderName: profile.senderName,
      recipientName: profile.recipientName,
      preferences: profile.preferences,
      ownerAddress: config.sponsorPublicKey,
      createTxHash: result.txHash,
    });

    await addAuditLog({
      vaultId: result.vaultId,
      action: "create_vault",
      status: "approved",
      txHash: result.txHash,
      amountStroops: initialDepositStroops.toString(),
    });

    const vault = await getVaultOnChain(result.vaultId);

    return NextResponse.json(
      {
        vaultId: result.vaultId,
        vaultProfile: profileKey,
        txHash: result.txHash,
        contractId: config.contractId,
        explorerUrl: getExplorerTxUrl(result.txHash),
        vault,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "CreateDemoVaultFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
