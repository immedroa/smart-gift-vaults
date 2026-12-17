import { NextRequest, NextResponse } from "next/server";
import {
  createVaultOnChain,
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
    };

    if (!body.ownerAddress || !body.ownerAddress.startsWith("G")) {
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
    const whitelist =
      Array.isArray(body.whitelist) && body.whitelist.length > 0
        ? body.whitelist
        : [config.merchantAddresses.coffee, config.merchantAddresses.poem];

    const startTimestamp =
      typeof body.startTimestamp === "number"
        ? body.startTimestamp
        : Math.floor(Date.now() / 1000) - 60;

    const prepared = await createVaultOnChain({
      owner: body.ownerAddress,
      agent: config.agentPublicKey,
      token: config.xlmSacId,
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
