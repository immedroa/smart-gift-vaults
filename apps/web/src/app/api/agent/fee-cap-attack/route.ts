import { NextRequest, NextResponse } from "next/server";
import { simulateInvalidFeeAttackOnChain } from "@/lib/stellar";
import { addAuditLog } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    let body: { vaultId?: number } = {};
    try {
      body = (await request.json()) as { vaultId?: number };
    } catch {
      body = {};
    }

    const result = await simulateInvalidFeeAttackOnChain();

    if (typeof body.vaultId === "number" && body.vaultId > 0) {
      await addAuditLog({
        vaultId: body.vaultId,
        action: "fee_cap_attack_501_bps",
        status: "blocked",
        errorCode: result.errorCode,
        errorName: result.errorName,
        rawError: result.rawSimulationError,
      });
    }

    return NextResponse.json(result, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "FeeCapAttackTestFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
