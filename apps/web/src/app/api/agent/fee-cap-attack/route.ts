import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { simulateInvalidFeeAttackOnChain } from "@/lib/stellar";
import { addAuditLog } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const rl = checkRateLimit(request, {
      key: "fee-cap-attack",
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
