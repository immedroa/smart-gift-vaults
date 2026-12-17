import { GoogleGenAI } from "@google/genai";
import { getStellarConfig, stroopsToXlm, xlmToStroops } from "@/lib/stellar";

export type MerchantSlug = "coffee" | "poem" | "luxury" | "shady";

export interface MerchantDefinition {
  slug: MerchantSlug;
  name: string;
  description: string;
  amountXlm: string;
  amountStroops: bigint;
  address: string;
  whitelistedInDemo: boolean;
}

export function getMerchantBySlug(slug: string): MerchantDefinition | null {
  const cfg = getStellarConfig();
  const catalog: Record<MerchantSlug, MerchantDefinition> = {
    coffee: {
      slug: "coffee",
      name: "Specialty Coffee",
      description: "Verifiable digital voucher for two artisan coffees",
      amountXlm: "3",
      amountStroops: xlmToStroops("3"),
      address: cfg.merchantAddresses.coffee,
      whitelistedInDemo: true,
    },
    poem: {
      slug: "poem",
      name: "AI Love Letter & Poem",
      description: "Personalized romantic letter or poem crafted by AI",
      amountXlm: "4",
      amountStroops: xlmToStroops("4"),
      address: cfg.merchantAddresses.poem,
      whitelistedInDemo: true,
    },
    luxury: {
      slug: "luxury",
      name: "VIP Luxury Gift",
      description: "High-ticket experience (exceeds the 5 XLM demo daily limit)",
      amountXlm: "50",
      amountStroops: xlmToStroops("50"),
      address: cfg.merchantAddresses.luxury,
      whitelistedInDemo: true,
    },
    shady: {
      slug: "shady",
      name: "Unverified Shady Shop",
      description: "Unauthorized merchant NOT included in the vault whitelist",
      amountXlm: "2",
      amountStroops: xlmToStroops("2"),
      address: cfg.merchantAddresses.shady,
      whitelistedInDemo: false,
    },
  };

  if (slug in catalog) {
    return catalog[slug as MerchantSlug];
  }
  return null;
}

export interface GeneratedSurprise {
  type: "coffee_voucher" | "poem_letter" | "generic_receipt";
  title: string;
  content: string;
  voucherCode?: string;
  generatedBy: "gemini" | "deterministic";
}

export async function generateMerchantSurprise(input: {
  merchant: MerchantDefinition;
  requestId: string;
  txHash: string;
  dayIndex: number;
  recipientName?: string;
  preferences?: string;
}): Promise<GeneratedSurprise> {
  const recipient = input.recipientName?.trim() || "my favorite person";

  if (input.merchant.slug === "coffee") {
    const shortCode = input.requestId.slice(0, 8).toUpperCase();
    const voucherCode = `STELLAR-CAFE-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "coffee_voucher",
      title: `Specialty Coffee Voucher — Day ${input.dayIndex + 1}`,
      content: `Verifiable voucher for ${recipient}: 2x artisan espressos or pour-overs at Specialty Coffee (${stroopsToXlm(input.merchant.amountStroops)} XLM settled on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "poem") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

    if (!apiKey) {
      console.warn(
        "[Gemini][merchant:poem] GEMINI_API_KEY is not set; using deterministic fallback."
      );
    } else {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = [
          `Write a warm, romantic short letter or poem in natural English (maximum 6 lines) for "${recipient}".`,
          input.preferences
            ? `Keep their preferences in mind: ${input.preferences}.`
            : "",
          `This is Day ${input.dayIndex + 1} of an on-chain Stellar Smart Gift Vault.`,
          `Return ONLY the letter/poem text with no extra commentary.`,
        ]
          .filter(Boolean)
          .join(" ");

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
        });
        const text = response.text?.trim();
        if (text) {
          return {
            type: "poem_letter",
            title: `Love Letter for ${recipient} — Day ${input.dayIndex + 1}`,
            content: text,
            generatedBy: "gemini",
          };
        }
        console.warn(
          `[Gemini][merchant:poem] Empty text returned (model=${model}); using deterministic fallback.`
        );
      } catch (err) {
        console.error(
          `[Gemini][merchant:poem] API call failed (model=${model}):`,
          err instanceof Error ? err.message : err
        );
      }
    }

    return {
      type: "poem_letter",
      title: `Love Letter for ${recipient} — Day ${input.dayIndex + 1}`,
      content: `Dear ${recipient},\nAnother day opens in our vault—quiet mornings, shared laughter, and small promises kept. Every moment with you is worth far more than anything locked on-chain.`,
      generatedBy: "deterministic",
    };
  }

  return {
    type: "generic_receipt",
    title: `${input.merchant.name} — Day ${input.dayIndex + 1}`,
    content: `On-chain verified purchase for ${recipient}.`,
    generatedBy: "deterministic",
  };
}
