import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  generateMerchantSurprise,
  getMerchantBySlug,
} from "@/lib/merchants/catalog";
import {
  getStellarConfig,
  getVaultOnChain,
  verifyDayUnlockedTx,
} from "@/lib/stellar";
import {
  consumeRequestAtomically,
  createPendingRequest,
  getPaymentRequest,
} from "@/lib/store/payment-requests";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const merchant = getMerchantBySlug(slug);
  if (!merchant) {
    return NextResponse.json(
      { error: "MerchantNotFound", message: `Unknown merchant slug: ${slug}` },
      { status: 404 }
    );
  }

  let body: {
    vaultId?: number;
    dayIndex?: number;
    recipientName?: string;
    preferences?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const txHashHeader = request.headers.get("x-payment-tx-hash")?.trim();
  const requestIdHeader = request.headers.get("x-request-id")?.trim();

  // Second call: payment proof provided -> verify via Stellar RPC & prevent replay
  if (txHashHeader || requestIdHeader) {
    if (!txHashHeader || !requestIdHeader) {
      return NextResponse.json(
        {
          error: "MissingPaymentHeaders",
          message: "Both X-Payment-Tx-Hash and X-Request-Id headers are required.",
        },
        { status: 400 }
      );
    }

    const stored = await getPaymentRequest(requestIdHeader);
    if (!stored) {
      return NextResponse.json(
        { error: "RequestNotFound", message: "Unknown or missing requestId." },
        { status: 404 }
      );
    }

    if (stored.status === "consumed") {
      return NextResponse.json(
        {
          error: "RequestAlreadyUsed",
          message: "This requestId has already been consumed (anti-replay protection).",
          requestId: stored.requestId,
          previousTxHash: stored.txHash,
        },
        { status: 409 }
      );
    }

    if (Date.now() > stored.expiresAt) {
      return NextResponse.json(
        { error: "RequestExpired", message: "Payment request has expired." },
        { status: 410 }
      );
    }

    if (stored.slug !== merchant.slug) {
      return NextResponse.json(
        {
          error: "MerchantMismatch",
          message: `requestId belongs to merchant '${stored.slug}', not '${merchant.slug}'.`,
        },
        { status: 400 }
      );
    }

    const verification = await verifyDayUnlockedTx(txHashHeader, {
      vaultId: stored.vaultId,
      dayIndex: stored.dayIndex,
      merchantAddress: stored.merchantAddress,
      amountStroops: BigInt(stored.amountStroops),
      requestIdHex: stored.requestId,
    });

    if (!verification.verified) {
      return NextResponse.json(
        {
          error: "PaymentVerificationFailed",
          message: verification.reason,
        },
        { status: 402 }
      );
    }

    const consumed = await consumeRequestAtomically(stored.requestId, txHashHeader);
    if (!consumed.ok) {
      const status = consumed.reason === "already_consumed" ? 409 : 400;
      return NextResponse.json(
        {
          error:
            consumed.reason === "already_consumed"
              ? "RequestAlreadyUsed"
              : "ConsumeFailed",
          message: `Cannot consume requestId: ${consumed.reason}`,
        },
        { status }
      );
    }

    const surprise = await generateMerchantSurprise({
      merchant,
      requestId: stored.requestId,
      txHash: txHashHeader,
      dayIndex: stored.dayIndex,
      recipientName: body.recipientName,
      preferences: body.preferences,
    });

    const config = getStellarConfig();
    const caip2Network =
      config.network === "mainnet" ? "stellar:pubnet" : "stellar:testnet";

    const responseBody = {
      ok: true,
      merchant: {
        slug: merchant.slug,
        name: merchant.name,
        address: merchant.address,
      },
      surprise,
      payment: {
        txHash: txHashHeader,
        requestId: stored.requestId,
        ledger: verification.ledger,
        amountXlm: stored.amountXlm,
        amountStroops: stored.amountStroops,
        grossAmount: verification.event.grossAmount,
        merchantAmount: verification.event.merchantAmount,
        feeAmount: verification.event.feeAmount,
        feeBps: verification.event.feeBps,
        treasury: verification.event.treasury,
        assetSymbol: verification.event.assetSymbol,
        verifiedOnChain: true,
      },
    };
    const paymentResponseHeader = Buffer.from(
      JSON.stringify({
        txHash: txHashHeader,
        network: caip2Network,
        requestId: stored.requestId,
        ledger: verification.ledger,
        grossAmount: verification.event.grossAmount,
        merchantAmount: verification.event.merchantAmount,
        feeAmount: verification.event.feeAmount,
        feeBps: verification.event.feeBps,
        treasury: verification.event.treasury,
        assetSymbol: verification.event.assetSymbol,
        verifiedOnChain: true,
      })
    ).toString("base64");

    return NextResponse.json(responseBody, {
      status: 200,
      headers: {
        "PAYMENT-RESPONSE": paymentResponseHeader,
      },
    });
  }

  // First call (no payment headers): issue HTTP 402 Payment Required challenge
  if (typeof body.vaultId !== "number" || typeof body.dayIndex !== "number") {
    return NextResponse.json(
      {
        error: "InvalidRequest",
        message: "vaultId (number) and dayIndex (number) are required.",
      },
      { status: 400 }
    );
  }

  const config = getStellarConfig();
  const caip2Network =
    config.network === "mainnet" ? "stellar:pubnet" : "stellar:testnet";
  const requestId = crypto.randomBytes(32).toString("hex");
  const pending = await createPendingRequest({
    requestId,
    slug: merchant.slug,
    vaultId: body.vaultId,
    dayIndex: body.dayIndex,
    merchantAddress: merchant.address,
    amountStroops: merchant.amountStroops,
    amountXlm: merchant.amountXlm,
  });

  let vaultAssetId = config.xlmSacId;
  let assetSymbol = "XLM";
  let feeBps = config.defaultFeeBps;
  let treasury = config.treasuryAddress;
  try {
    const vault = await getVaultOnChain(body.vaultId);
    vaultAssetId = vault.token;
    assetSymbol = vault.assetSymbol;
    feeBps = vault.feeBps;
    treasury = vault.treasury;
  } catch {
    // Keep defaults if vault does not exist yet (e.g. negative simulation)
  }

  const challengePayload = {
    protocol: "x402-soroban-vault",
    network: caip2Network,
    contractId: config.contractId,
    asset: vaultAssetId,
    assetSymbol,
    treasury,
    feeBps,
    merchantAddress: merchant.address,
    amountStroops: pending.amountStroops,
    amountXlm: pending.amountXlm,
    requestId: pending.requestId,
    expiresAt: pending.expiresAt,
    vaultId: pending.vaultId,
    dayIndex: pending.dayIndex,
  };
  const paymentRequiredHeader = Buffer.from(
    JSON.stringify(challengePayload)
  ).toString("base64");

  return NextResponse.json(challengePayload, {
    status: 402,
    headers: {
      "PAYMENT-REQUIRED": paymentRequiredHeader,
    },
  });
}
