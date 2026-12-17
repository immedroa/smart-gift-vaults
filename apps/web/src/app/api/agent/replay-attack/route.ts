import { NextRequest, NextResponse } from "next/server";
import { POST as handleMerchantPost } from "@/app/api/merchants/[slug]/route";
import { getMerchantBySlug } from "@/lib/merchants/catalog";
import { getVaultOnChain, unlockDayAndPayOnChain } from "@/lib/stellar";
import { addAuditLog, getUnlockedDays } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { vaultId?: number };
    if (typeof body.vaultId !== "number") {
      return NextResponse.json(
        { error: "InvalidRequest", message: "vaultId (number) is required." },
        { status: 400 }
      );
    }

    const unlockedDays = await getUnlockedDays(body.vaultId);
    if (unlockedDays.length === 0) {
      return NextResponse.json(
        {
          error: "NoUnlockedDayYet",
          message:
            "Open at least one day first to capture a consumed request_id and simulate a replay attack.",
        },
        { status: 400 }
      );
    }

    const target = unlockedDays[0];
    const merchant = getMerchantBySlug(target.merchantSlug);
    if (!merchant) {
      return NextResponse.json(
        { error: "MerchantNotFound", message: `Unknown merchant: ${target.merchantSlug}` },
        { status: 400 }
      );
    }

    // 1. Replay against HTTP 402 Merchant endpoint -> expect 409 Conflict
    const merchantReplayRes = await handleMerchantPost(
      new NextRequest(`http://internal.local/api/merchants/${merchant.slug}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Payment-Tx-Hash": target.txHash,
          "X-Request-Id": target.requestId,
        },
        body: JSON.stringify({
          vaultId: body.vaultId,
          dayIndex: target.dayIndex,
        }),
      }),
      { params: Promise.resolve({ slug: merchant.slug }) }
    );
    const merchantReplayBody = await merchantReplayRes.json();

    // 2. Replay on Soroban by reusing the same request_id on an unclaimed unlocked day (if any)
    const vault = await getVaultOnChain(body.vaultId);
    const nowSec = Math.floor(Date.now() / 1000);
    const unlockedWindowCount =
      nowSec >= vault.startTimestamp
        ? Math.min(
            vault.totalDays,
            Math.floor((nowSec - vault.startTimestamp) / 86_400) + 1
          )
        : 0;

    let testDayIndex = target.dayIndex;
    for (let i = 0; i < unlockedWindowCount; i++) {
      if ((vault.claimedMask & (1 << i)) === 0) {
        testDayIndex = i;
        break;
      }
    }

    const onChainResult = await unlockDayAndPayOnChain({
      vaultId: body.vaultId,
      dayIndex: testDayIndex,
      merchantAddress: merchant.address,
      amountStroops: BigInt(target.amountStroops),
      requestIdHex: target.requestId,
    });

    if (onChainResult.ok) {
      throw new Error("Replay attack unexpectedly succeeded on-chain!");
    }

    await addAuditLog({
      vaultId: body.vaultId,
      action: `replay_attack_day_${testDayIndex}`,
      status: "blocked",
      errorCode: onChainResult.errorCode,
      errorName: onChainResult.errorName,
      rawError: `HTTP ${merchantReplayRes.status} (${merchantReplayBody.error ?? "Replay"}) | Soroban: ${onChainResult.rawSimulationError}`,
      merchantSlug: merchant.slug,
      amountStroops: target.amountStroops,
    });

    return NextResponse.json(
      {
        blocked: true,
        reusedRequestId: target.requestId,
        merchantReplay: {
          status: merchantReplayRes.status,
          error: merchantReplayBody.error ?? "RequestAlreadyUsed",
          message: merchantReplayBody.message,
        },
        onChainReplay: {
          testedDayIndex: testDayIndex,
          errorCode: onChainResult.errorCode,
          errorName: onChainResult.errorName,
          rawSimulationError: onChainResult.rawSimulationError,
        },
      },
      { status: 409 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "ReplayAttackTestFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
