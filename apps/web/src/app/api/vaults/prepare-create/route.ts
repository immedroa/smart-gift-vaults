import { NextRequest, NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import {
  type AssetSymbol,
  MAX_FEE_BPS,
  createVaultOnChain,
  getAssetBySymbol,
  getStellarConfig,
  xlmToStroops,
} from "@/lib/stellar";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      ownerAddress?: string;
      initialDepositXlm?: string | number;
      dailyLimitXlm?: string | number;
      totalDays?: number;
      startTimestamp?: number;
      whitelist?: string[];
      assetSymbol?: string;
      treasury?: string;
      feeBps?: number;
    };

    if (!body.ownerAddress || !StrKey.isValidEd25519PublicKey(body.ownerAddress.trim())) {
      return NextResponse.json(
        { error: "InvalidOwnerAddress", message: "Valid Stellar G... ownerAddress required." },
        { status: 400 }
      );
    }

    const totalDays = Number(body.totalDays ?? 12);
    if (!Number.isInteger(totalDays) || totalDays < 1 || totalDays > 32) {
      return NextResponse.json(
        { error: "InvalidTotalDays", message: "totalDays must be between 1 and 32." },
        { status: 400 }
      );
    }

    const assetSymbol: AssetSymbol =
      body.assetSymbol === "USDC" ? "USDC" : "XLM";
    if (body.assetSymbol && body.assetSymbol !== "XLM" && body.assetSymbol !== "USDC") {
      return NextResponse.json(
        { error: "UnsupportedAsset", message: "assetSymbol must be 'XLM' or 'USDC'." },
        { status: 400 }
      );
    }

    const initialDepositStroops = xlmToStroops(body.initialDepositXlm ?? "30");
    const dailyLimitStroops = xlmToStroops(body.dailyLimitXlm ?? "5");

    if (dailyLimitStroops <= 0n || dailyLimitStroops > initialDepositStroops) {
      return NextResponse.json(
        {
          error: "InvalidLimits",
          message: "dailyLimitXlm must be > 0 and <= initialDepositXlm.",
        },
        { status: 400 }
      );
    }

    const config = getStellarConfig();
    if (body.treasury && body.treasury.trim() !== config.treasuryAddress) {
      return NextResponse.json(
        {
          error: "InvalidTreasury",
          message: "Vault treasury must match the protocol treasury address.",
        },
        { status: 400 }
      );
    }
    const treasury = config.treasuryAddress;

    const feeBps =
      body.feeBps !== undefined ? Number(body.feeBps) : config.defaultFeeBps;
    if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > MAX_FEE_BPS) {
      return NextResponse.json(
        {
          error: "InvalidFeeBps",
          message: `feeBps must be an integer between 0 and ${MAX_FEE_BPS} (5.00%).`,
        },
        { status: 400 }
      );
    }

    const whitelist =
      Array.isArray(body.whitelist) && body.whitelist.length > 0
        ? body.whitelist.map((addr) => String(addr).trim())
        : [config.merchantAddresses.coffee, config.merchantAddresses.poem];

    const invalidWhitelistAddr = whitelist.find(
      (addr) => !StrKey.isValidEd25519PublicKey(addr)
    );
    if (invalidWhitelistAddr !== undefined) {
      return NextResponse.json(
        {
          error: "InvalidWhitelistAddress",
          message: `Invalid Stellar G... address in whitelist: ${invalidWhitelistAddr}`,
        },
        { status: 400 }
      );
    }

    const startTimestamp =
      typeof body.startTimestamp === "number"
        ? body.startTimestamp
        : Math.floor(Date.now() / 1000) - 60;

    const selectedAsset = getAssetBySymbol(assetSymbol);

    const prepared = await createVaultOnChain({
      owner: body.ownerAddress.trim(),
      agent: config.agentPublicKey,
      token: selectedAsset.sacId,
      assetSymbol,
      treasury,
      feeBps,
      initialDepositStroops,
      dailyLimitStroops,
      totalDays,
      startTimestamp,
      whitelist,
      unsignedOnly: true,
    });

    if (!prepared.unsignedOnly) {
      throw new Error("Expected unsigned XDR");
    }

    return NextResponse.json({ xdr: prepared.xdr }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "PrepareCreateFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 400 }
    );
  }
}
