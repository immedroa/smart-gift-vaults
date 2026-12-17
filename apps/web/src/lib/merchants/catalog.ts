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
      name: "Café Especial",
      description: "Cupón digital de café de especialidad para dos",
      amountXlm: "3",
      amountStroops: xlmToStroops("3"),
      address: cfg.merchantAddresses.coffee,
      whitelistedInDemo: true,
    },
    poem: {
      slug: "poem",
      name: "Carta / Poema IA",
      description: "Carta personalizada o poema generado por IA",
      amountXlm: "4",
      amountStroops: xlmToStroops("4"),
      address: cfg.merchantAddresses.poem,
      whitelistedInDemo: true,
    },
    luxury: {
      slug: "luxury",
      name: "Regalo VIP",
      description: "Experiencia de lujo (supera el límite diario demo de 5 XLM)",
      amountXlm: "50",
      amountStroops: xlmToStroops("50"),
      address: cfg.merchantAddresses.luxury,
      whitelistedInDemo: true,
    },
    shady: {
      slug: "shady",
      name: "Tienda Sospechosa",
      description: "Comercio NO autorizado fuera de la whitelist",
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
  const recipient = input.recipientName?.trim() || "mi persona favorita";

  if (input.merchant.slug === "coffee") {
    const shortCode = input.requestId.slice(0, 8).toUpperCase();
    const voucherCode = `STELLAR-CAFE-D${input.dayIndex + 1}-${shortCode}`;
    return {
      type: "coffee_voucher",
      title: `Cupón de Café Especial — Día ${input.dayIndex + 1}`,
      content: `Vale verificable para ${recipient}: 2x Espresso o Latte de especialidad en Café Especial (${stroopsToXlm(input.merchant.amountStroops)} XLM liquidados on-chain).`,
      voucherCode,
      generatedBy: "deterministic",
    };
  }

  if (input.merchant.slug === "poem") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = [
          `Escribe una carta breve o poema romántico y cálido en español (máximo 6 líneas) para "${recipient}".`,
          input.preferences
            ? `Ten en cuenta sus gustos: ${input.preferences}.`
            : "",
          `Es la sorpresa del Día ${input.dayIndex + 1} de un calendario de regalo en Stellar.`,
          `Devuelve únicamente el texto de la carta/poema, sin explicaciones adicionales.`,
        ]
          .filter(Boolean)
          .join(" ");

        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: prompt,
        });
        const text = response.text?.trim();
        if (text) {
          return {
            type: "poem_letter",
            title: `Carta / Poema para ${recipient} — Día ${input.dayIndex + 1}`,
            content: text,
            generatedBy: "gemini",
          };
        }
      } catch {
        // Fall back to deterministic letter below
      }
    }

    return {
      type: "poem_letter",
      title: `Carta / Poema para ${recipient} — Día ${input.dayIndex + 1}`,
      content: `Querida/o ${recipient},\nHoy el calendario abre un pequeño instante solo para nosotros: entre luces tranquilas y promesas cumplidas, cada día contigo vale más que cualquier tesoro guardado en la red.`,
      generatedBy: "deterministic",
    };
  }

  return {
    type: "generic_receipt",
    title: `${input.merchant.name} — Día ${input.dayIndex + 1}`,
    content: `Compra verificada on-chain para ${recipient}.`,
    generatedBy: "deterministic",
  };
}
