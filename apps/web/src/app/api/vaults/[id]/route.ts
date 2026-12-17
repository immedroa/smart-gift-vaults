import { NextRequest, NextResponse } from "next/server";
import { ALL_MERCHANT_SLUGS, getMerchantBySlug } from "@/lib/merchants/catalog";
import { getPublicContractInfo, getVaultOnChain } from "@/lib/stellar";
import { getAuditLogs, getUnlockedDays, getVaultMetadata } from "@/lib/store";

export async function GET(
  _request: NextRequest,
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

    const [vault, metadata, unlockedDays, auditLogs] = await Promise.all([
      getVaultOnChain(vaultId),
      getVaultMetadata(vaultId),
      getUnlockedDays(vaultId),
      getAuditLogs(vaultId),
    ]);

    const contractInfo = getPublicContractInfo();
    const merchants = ALL_MERCHANT_SLUGS.map((s) => getMerchantBySlug(s))
      .filter(Boolean)
      .map((m) => ({
        slug: m!.slug,
        name: m!.name,
        description: m!.description,
        amountXlm: m!.amountXlm,
        amountStroops: m!.amountStroops.toString(),
        address: m!.address,
      }));

    return NextResponse.json(
      {
        vault,
        metadata,
        unlockedDays,
        auditLogs,
        merchants,
        contractInfo,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "VaultFetchFailed",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 404 }
    );
  }
}
