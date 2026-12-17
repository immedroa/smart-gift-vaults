import { NextResponse } from "next/server";
import { getMerchantBySlug, type MerchantSlug } from "@/lib/merchants/catalog";
import { getPublicContractInfo } from "@/lib/stellar";

export async function GET() {
  try {
    const info = getPublicContractInfo();
    const slugs: MerchantSlug[] = ["coffee", "poem", "luxury", "shady"];
    const merchants = slugs
      .map((s) => getMerchantBySlug(s))
      .filter(Boolean)
      .map((m) => ({
        slug: m!.slug,
        name: m!.name,
        description: m!.description,
        amountXlm: m!.amountXlm,
        amountStroops: m!.amountStroops.toString(),
        address: m!.address,
        whitelistedInDemo: m!.whitelistedInDemo,
      }));

    return NextResponse.json({ ...info, merchants }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error: "ConfigError",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
