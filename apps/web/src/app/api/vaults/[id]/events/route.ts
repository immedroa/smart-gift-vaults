import { NextRequest, NextResponse } from "next/server";
import { getVaultEventsOnChain } from "@/lib/stellar";

export async function GET(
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

    const cursor = request.nextUrl.searchParams.get("cursor")?.trim() || undefined;
    const result = await getVaultEventsOnChain(vaultId, cursor);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "GetEventsFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
