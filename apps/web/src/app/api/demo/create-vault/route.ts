import { NextResponse } from "next/server";
import {
  createVaultOnChain,
  getExplorerTxUrl,
  getStellarConfig,
  getVaultOnChain,
  xlmToStroops,
} from "@/lib/stellar";
import { addAuditLog, saveVaultMetadata } from "@/lib/store";

export const maxDuration = 60;

const SECONDS_PER_DAY = 86_400;

export async function POST() {
  try {
    const config = getStellarConfig();
    // Set start_timestamp 2 days in the past so day_index 0, 1, and 2 are immediately unlocked,
    // while day_index 3..11 enforce DayLocked on-chain.
    const startTimestamp = Math.floor(Date.now() / 1000) - 2 * SECONDS_PER_DAY;
    const initialDepositStroops = xlmToStroops("480");

    const result = await createVaultOnChain({
      owner: config.sponsorPublicKey,
      agent: config.agentPublicKey,
      token: config.xlmSacId,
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
      title: "Couples' Advent Gift Vault — Live Demo",
      occasion: "Advent Calendar",
      senderName: "Alex",
      recipientName: "Maya",
      preferences:
        "Specialty espresso in the morning, handwritten romantic notes, and thoughtful daily surprises.",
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
