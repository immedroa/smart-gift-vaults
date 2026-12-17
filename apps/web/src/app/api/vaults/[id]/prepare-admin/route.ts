import { NextRequest, NextResponse } from "next/server";
import { prepareAdminTxOnChain } from "@/lib/stellar";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const vaultId = Number(id);
    if (!Number.isInteger(vaultId) || vaultId <= 0) {
      return NextResponse.json(
        { error: "InvalidVaultId", message: `Invalid vault id: ${id}` },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      ownerAddress?: string;
      action?: "set_paused" | "withdraw_remaining";
      paused?: boolean;
    };

    if (!body.ownerAddress || !body.action) {
      return NextResponse.json(
        {
          error: "InvalidRequest",
          message: "ownerAddress and action ('set_paused' | 'withdraw_remaining') required.",
        },
        { status: 400 }
      );
    }

    const prepared = await prepareAdminTxOnChain({
      vaultId,
      ownerAddress: body.ownerAddress,
      action: body.action,
      paused: body.paused,
    });

    return NextResponse.json(prepared, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "PrepareAdminFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 400 }
    );
  }
}
