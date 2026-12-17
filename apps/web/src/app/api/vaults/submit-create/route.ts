import { NextRequest, NextResponse } from "next/server";
import { getExplorerTxUrl, submitSignedTxXdr } from "@/lib/stellar";
import { addAuditLog, saveVaultMetadata } from "@/lib/store";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      signedXdr?: string;
      metadata?: {
        title?: string;
        occasion?: string;
        senderName?: string;
        recipientName?: string;
        preferences?: string;
        ownerAddress?: string;
      };
    };

    if (!body.signedXdr) {
      return NextResponse.json(
        { error: "MissingSignedXdr", message: "signedXdr is required." },
        { status: 400 }
      );
    }

    const result = await submitSignedTxXdr(body.signedXdr);

    let vaultId: number | null =
      result.returnValue !== null && result.returnValue !== undefined
        ? Number(result.returnValue)
        : null;

    if (!vaultId) {
      const createdEvent = result.events.find((ev) => {
        const t0 = String(ev.topics[0] ?? "").toLowerCase();
        return t0 === "vault_created" || t0 === "vaultcreated";
      });
      if (createdEvent && createdEvent.topics[1] !== undefined) {
        vaultId = Number(createdEvent.topics[1]);
      }
    }

    if (!vaultId || Number.isNaN(vaultId)) {
      throw new Error("Could not extract vaultId from submitted transaction.");
    }

    const meta = body.metadata ?? {};
    await saveVaultMetadata({
      vaultId,
      title: meta.title?.trim() || `Smart Gift Vault #${vaultId}`,
      occasion: meta.occasion?.trim() || "Advent Calendar",
      senderName: meta.senderName?.trim() || null,
      recipientName: meta.recipientName?.trim() || null,
      preferences: meta.preferences?.trim() || null,
      ownerAddress: meta.ownerAddress?.trim() || "",
      createTxHash: result.txHash,
    });

    await addAuditLog({
      vaultId,
      action: "create_vault",
      status: "approved",
      txHash: result.txHash,
    });

    return NextResponse.json(
      {
        vaultId,
        txHash: result.txHash,
        explorerUrl: getExplorerTxUrl(result.txHash),
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "SubmitCreateFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 400 }
    );
  }
}
