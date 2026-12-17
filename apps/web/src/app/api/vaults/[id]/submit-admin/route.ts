import { NextRequest, NextResponse } from "next/server";
import {
  assertTxTargetsContract,
  getExplorerTxUrl,
  getVaultOnChain,
  submitSignedTxXdr,
} from "@/lib/stellar";
import { addAuditLog } from "@/lib/store";

export const maxDuration = 60;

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
      signedXdr?: string;
      action?: string;
    };
    if (!body.signedXdr) {
      return NextResponse.json(
        { error: "MissingSignedXdr", message: "signedXdr is required." },
        { status: 400 }
      );
    }

    assertTxTargetsContract(body.signedXdr);

    const result = await submitSignedTxXdr(body.signedXdr);
    const vault = await getVaultOnChain(vaultId);

    await addAuditLog({
      vaultId,
      action: body.action || "admin_tx",
      status: "approved",
      txHash: result.txHash,
    });

    return NextResponse.json(
      {
        txHash: result.txHash,
        explorerUrl: getExplorerTxUrl(result.txHash),
        vault,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "SubmitAdminFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 400 }
    );
  }
}
