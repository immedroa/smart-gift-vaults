import { NextResponse } from "next/server";
import {
  createVaultOnChain,
  getExplorerTxUrl,
  getStellarConfig,
  getVaultOnChain,
  xlmToStroops,
} from "@/lib/stellar";

export async function POST() {
  try {
    const config = getStellarConfig();
    // 60s in the past ensures Day 0 is immediately unlocked against Testnet ledger closeTime,
    // while Day 1 remains ~24 hours locked.
    const startTimestamp = Math.floor(Date.now() / 1000) - 60;

    const result = await createVaultOnChain({
      owner: config.sponsorPublicKey,
      agent: config.agentPublicKey,
      token: config.xlmSacId,
      initialDepositStroops: xlmToStroops("60"),
      dailyLimitStroops: xlmToStroops("5"),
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
