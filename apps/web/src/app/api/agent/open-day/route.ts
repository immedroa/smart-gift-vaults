import { NextRequest, NextResponse } from "next/server";
import { POST as handleMerchantPost } from "@/app/api/merchants/[slug]/route";
import { chooseMerchant } from "@/lib/agent/curator";
import { getMerchantBySlug } from "@/lib/merchants/catalog";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getExplorerTxUrl, unlockDayAndPayOnChain } from "@/lib/stellar";
import {
  addAuditLog,
  getUnlockedDays,
  getVaultMetadata,
  saveUnlockedDay,
} from "@/lib/store";
import { normalizeVaultProfile } from "@/lib/vaults/profiles";

export const maxDuration = 60;

interface X402Challenge {
  protocol: string;
  network: string;
  contractId: string;
  asset: string;
  merchantAddress: string;
  amountStroops: string;
  amountXlm: string;
  requestId: string;
  expiresAt: number;
  vaultId: number;
  dayIndex: number;
}

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(request, {
      key: "agent-open-day",
      limit: 20,
      windowMs: 10 * 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: "RateLimited",
          message: `Too many requests. Retry in ${rl.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    const body = (await request.json()) as {
      vaultId?: number;
      dayIndex?: number;
      recipientName?: string;
      preferences?: string;
      forcedMerchantSlug?: string;
      vaultProfile?: string;
    };

    if (typeof body.vaultId !== "number" || typeof body.dayIndex !== "number") {
      return NextResponse.json(
        {
          error: "InvalidRequest",
          message: "vaultId (number) and dayIndex (number) are required.",
        },
        { status: 400 }
      );
    }

    // 1. Load previously unlocked days & metadata so the agent varies surprises and respects vaultProfile
    const [previousDays, metadata] = await Promise.all([
      getUnlockedDays(body.vaultId),
      getVaultMetadata(body.vaultId),
    ]);
    const vaultProfile = normalizeVaultProfile(
      body.vaultProfile ?? metadata?.occasion
    );
    const decision = await chooseMerchant({
      recipientName: body.recipientName,
      preferences: body.preferences,
      forcedMerchantSlug: body.forcedMerchantSlug,
      previousMerchantSlugs: previousDays.map((d) => d.merchantSlug),
      vaultProfile,
    });

    const merchant = getMerchantBySlug(decision.slug);
    if (!merchant) {
      return NextResponse.json(
        { error: "UnknownMerchant", message: `Invalid merchant: ${decision.slug}` },
        { status: 400 }
      );
    }

    // 2. Request resource -> expect HTTP 402 Payment Required challenge
    const merchantReqBody = JSON.stringify({
      vaultId: body.vaultId,
      dayIndex: body.dayIndex,
      recipientName: body.recipientName,
      preferences: body.preferences,
    });
    const challengeRes = await handleMerchantPost(
      new NextRequest(`http://internal.local/api/merchants/${merchant.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: merchantReqBody,
      }),
      { params: Promise.resolve({ slug: merchant.slug }) }
    );

    if (challengeRes.status !== 402) {
      const errBody = await challengeRes.text();
      return NextResponse.json(
        {
          error: "UnexpectedMerchantResponse",
          message: `Expected HTTP 402 from merchant, got ${challengeRes.status}: ${errBody}`,
        },
        { status: 502 }
      );
    }

    const challenge = (await challengeRes.json()) as X402Challenge;

    // 3. Simulate first, then execute unlock_day_and_pay on Soroban
    const onChainResult = await unlockDayAndPayOnChain({
      vaultId: body.vaultId,
      dayIndex: body.dayIndex,
      merchantAddress: challenge.merchantAddress,
      amountStroops: BigInt(challenge.amountStroops),
      requestIdHex: challenge.requestId,
    });

    // 4. If Soroban simulation rejects, record audit log and return structured 400
    if (!onChainResult.ok) {
      await addAuditLog({
        vaultId: body.vaultId,
        action: `unlock_day_${body.dayIndex}`,
        status: "blocked",
        errorCode: onChainResult.errorCode,
        errorName: onChainResult.errorName,
        rawError: onChainResult.rawSimulationError,
        merchantSlug: merchant.slug,
        amountStroops: challenge.amountStroops,
      });

      return NextResponse.json(
        {
          blocked: true,
          errorCode: onChainResult.errorCode,
          errorName: onChainResult.errorName,
          rawSimulationError: onChainResult.rawSimulationError,
          attemptedMerchant: {
            slug: merchant.slug,
            name: merchant.name,
            address: merchant.address,
          },
          attemptedAmountXlm: challenge.amountXlm,
          agentReasoning: decision.reasoning,
          requestId: challenge.requestId,
        },
        { status: 400 }
      );
    }

    // 5. Retry merchant with proof headers (X-Payment-Tx-Hash + X-Request-Id)
    const fulfillRes = await handleMerchantPost(
      new NextRequest(`http://internal.local/api/merchants/${merchant.slug}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Payment-Tx-Hash": onChainResult.txHash,
          "X-Request-Id": challenge.requestId,
        },
        body: merchantReqBody,
      }),
      { params: Promise.resolve({ slug: merchant.slug }) }
    );

    const fulfillJson = await fulfillRes.json();
    if (!fulfillRes.ok) {
      return NextResponse.json(
        {
          error: "MerchantFulfillmentFailed",
          status: fulfillRes.status,
          details: fulfillJson,
        },
        { status: fulfillRes.status }
      );
    }

    await saveUnlockedDay({
      vaultId: body.vaultId,
      dayIndex: body.dayIndex,
      merchantSlug: merchant.slug,
      amountStroops: challenge.amountStroops,
      txHash: onChainResult.txHash,
      requestId: challenge.requestId,
      agentReasoning: decision.reasoning,
      surprisePayload: fulfillJson.surprise ?? {},
    });

    await addAuditLog({
      vaultId: body.vaultId,
      action: `unlock_day_${body.dayIndex}`,
      status: "approved",
      txHash: onChainResult.txHash,
      merchantSlug: merchant.slug,
      amountStroops: challenge.amountStroops,
    });

    return NextResponse.json(
      {
        blocked: false,
        txHash: onChainResult.txHash,
        explorerUrl: getExplorerTxUrl(onChainResult.txHash),
        agentReasoning: decision.reasoning,
        surprise: fulfillJson.surprise,
        payment: fulfillJson.payment,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "AgentOpenDayFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
