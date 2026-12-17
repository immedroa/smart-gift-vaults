import { GoogleGenAI } from "@google/genai";
import { MerchantSlug } from "@/lib/merchants/catalog";

export interface CuratorDecision {
  slug: MerchantSlug;
  reasoning: string;
  decidedBy: "forced" | "gemini" | "deterministic";
}

const VALID_SLUGS = new Set<string>(["coffee", "poem", "luxury", "shady"]);

export async function chooseMerchant(input: {
  recipientName?: string;
  preferences?: string;
  forcedMerchantSlug?: string;
}): Promise<CuratorDecision> {
  if (input.forcedMerchantSlug && VALID_SLUGS.has(input.forcedMerchantSlug)) {
    return {
      slug: input.forcedMerchantSlug as MerchantSlug,
      reasoning: `Comercio seleccionado explícitamente para prueba/inspección: ${input.forcedMerchantSlug}.`,
      decidedBy: "forced",
    };
  }

  const prefs = input.preferences?.trim() || "";
  const recipient = input.recipientName?.trim() || "tu pareja";
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = [
        `Eres el agente curador de regalos de Smart Gift Vault.`,
        `Debes elegir EXACTAMENTE uno de estos dos comercios para ${recipient}: "coffee" (Café Especial, 3 XLM) o "poem" (Carta / Poema IA, 4 XLM).`,
        prefs ? `Preferencias del destinatario: "${prefs}".` : `No hay preferencias específicas.`,
        `Responde únicamente en JSON válido con el formato: {"slug":"coffee"|"poem","reasoning":"razón breve en español"}`,
      ].join(" ");

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });
      const raw = response.text?.trim() ?? "";
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          slug?: string;
          reasoning?: string;
        };
        if (parsed.slug === "coffee" || parsed.slug === "poem") {
          return {
            slug: parsed.slug,
            reasoning:
              parsed.reasoning?.trim() ||
              `Elegí ${parsed.slug} según las preferencias de ${recipient}.`,
            decidedBy: "gemini",
          };
        }
      }
    } catch {
      // Fall back to deterministic selection below
    }
  }

  const lower = prefs.toLowerCase();
  if (
    lower.includes("poema") ||
    lower.includes("carta") ||
    lower.includes("romántic") ||
    lower.includes("romantic") ||
    lower.includes("escrib")
  ) {
    return {
      slug: "poem",
      reasoning: `Seleccioné Carta / Poema IA (4 XLM) porque las preferencias de ${recipient} destacan detalles escritos y románticos.`,
      decidedBy: "deterministic",
    };
  }

  return {
    slug: "coffee",
    reasoning: `Seleccioné Café Especial (3 XLM) como sorpresa cálida y práctica dentro del presupuesto diario para ${recipient}.`,
    decidedBy: "deterministic",
  };
}
