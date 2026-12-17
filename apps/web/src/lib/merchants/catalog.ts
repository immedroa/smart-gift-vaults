import { GoogleGenAI } from "@google/genai";
import { getStellarConfig, stroopsToXlm, xlmToStroops } from "@/lib/stellar";

export type MerchantSlug =
  | "poem"
  | "ai-credits"
  | "depin-data"
  | "coffee"
  | "dessert"
  | "streaming"
  | "luxury"
  | "shady";

export const CURATABLE_MERCHANT_SLUGS: MerchantSlug[] = [
  "poem",
  "ai-credits",
  "depin-data",
  "coffee",
  "dessert",
  "streaming",
];

export const ALL_MERCHANT_SLUGS: MerchantSlug[] = [
  ...CURATABLE_MERCHANT_SLUGS,
  "luxury",
  "shady",
];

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
    poem: {
      slug: "poem",
      name: "AI Love Letter & Custom Card",
      description: "Personalized romantic letter or poem crafted by AI (~$0.60)",
      amountXlm: "5",
      amountStroops: xlmToStroops("5"),
      address: cfg.merchantAddresses.poem,
      whitelistedInDemo: true,
    },
    "ai-credits": {
      slug: "ai-credits",
      name: "AI Compute Token Pack",
      description: "1M LLM tokens voucher for AI apps (~$1.50)",
      amountXlm: "12",
      amountStroops: xlmToStroops("12"),
      address: cfg.merchantAddresses.poem,
      whitelistedInDemo: true,
    },
    "depin-data": {
      slug: "depin-data",
      name: "DePIN 1GB eSIM / Storage Pass",
      description: "Decentralized 1GB eSIM or storage pass (~$2.00)",
      amountXlm: "16",
      amountStroops: xlmToStroops("16"),
      address: cfg.merchantAddresses.coffee,
      whitelistedInDemo: true,
    },
    coffee: {
      slug: "coffee",
      name: "Specialty Coffee Voucher",
      description: "Verifiable voucher for 1 artisan espresso or latte (~$3.50)",
      amountXlm: "28",
      amountStroops: xlmToStroops("28"),
      address: cfg.merchantAddresses.coffee,
      whitelistedInDemo: true,
    },
    dessert: {
      slug: "dessert",
      name: "Artisan Dessert Voucher",
      description: "Verifiable patisserie or gelato treat voucher (~$4.00)",
      amountXlm: "32",
      amountStroops: xlmToStroops("32"),
      address: cfg.merchantAddresses.coffee,
      whitelistedInDemo: true,
    },
    streaming: {
      slug: "streaming",
      name: "Digital Movie Rental / Indie Pass",
      description: "1-month indie film pass or digital movie rental (~$5.00)",
      amountXlm: "40",
      amountStroops: xlmToStroops("40"),
      address: cfg.merchantAddresses.poem,
      whitelistedInDemo: true,
    },
    luxury: {
      slug: "luxury",
      name: "VIP Luxury Gift",
      description:
        "High-ticket experience (200 XLM — exceeds the 40 XLM demo daily limit)",
      amountXlm: "200",
      amountStroops: xlmToStroops("200"),
      address: cfg.merchantAddresses.luxury,
      whitelistedInDemo: true,
    },
    shady: {
      slug: "shady",
      name: "Unverified Shady Shop",
      description: "Unauthorized merchant NOT included in the vault whitelist",
      amountXlm: "10",
      amountStroops: xlmToStroops("10"),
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
  type: "coffee_voucher" | "poem_letter" | "digital_voucher" | "generic_receipt";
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
  const shortCode = input.requestId.slice(0, 8).toUpperCase();
  const settledXlm = stroopsToXlm(input.merchant.amountStroops);

  if (input.merchant.slug === "coffee") {
    const voucherCode = `STELLAR-CAFE-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "coffee_voucher",
      title: `Specialty Coffee Voucher — Day ${input.dayIndex + 1}`,
      content: `Verifiable voucher for ${recipient}: 1 artisan espresso or latte at Specialty Coffee (${settledXlm} XLM settled on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "ai-credits") {
    const voucherCode = `STELLAR-AI-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "digital_voucher",
      title: `AI Compute Token Pack (1M Tokens) — Day ${input.dayIndex + 1}`,
      content: `Redeemable 1M LLM token pack for ${recipient} (${settledXlm} XLM settled on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "depin-data") {
    const voucherCode = `STELLAR-DEPIN-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "digital_voucher",
      title: `DePIN 1GB eSIM / Storage Pass — Day ${input.dayIndex + 1}`,
      content: `Decentralized 1GB travel eSIM & encrypted storage pass for ${recipient} (${settledXlm} XLM settled on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "dessert") {
    const voucherCode = `STELLAR-DESSERT-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "digital_voucher",
      title: `Artisan Dessert Voucher — Day ${input.dayIndex + 1}`,
      content: `Verifiable artisan pastry or gelato voucher for ${recipient} (${settledXlm} XLM settled on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "streaming") {
    const voucherCode = `STELLAR-STREAM-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "digital_voucher",
      title: `Digital Movie Rental / Indie Pass — Day ${input.dayIndex + 1}`,
      content: `1-month indie cinema pass & movie night voucher for ${recipient} (${settledXlm} XLM settled on-chain).`,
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
            title: `AI Love Letter & Custom Card for ${recipient} — Day ${input.dayIndex + 1}`,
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
      title: `AI Love Letter & Custom Card for ${recipient} — Day ${input.dayIndex + 1}`,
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
