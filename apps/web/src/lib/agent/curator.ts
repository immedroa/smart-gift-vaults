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
  previousMerchantSlugs?: string[];
}): Promise<CuratorDecision> {
  if (input.forcedMerchantSlug && VALID_SLUGS.has(input.forcedMerchantSlug)) {
    return {
      slug: input.forcedMerchantSlug as MerchantSlug,
      reasoning: `Merchant explicitly selected for testing/inspection: ${input.forcedMerchantSlug}.`,
      decidedBy: "forced",
    };
  }

  const prefs = input.preferences?.trim() || "";
  const recipient = input.recipientName?.trim() || "your partner";
  const previousSlugs = (input.previousMerchantSlugs ?? []).filter(Boolean);
  const lastSlug =
    previousSlugs.length > 0
      ? previousSlugs[previousSlugs.length - 1]
      : undefined;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (!apiKey) {
    console.warn(
      "[Gemini][curator] GEMINI_API_KEY is not set; using deterministic fallback."
    );
  } else {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const historyNote =
        previousSlugs.length > 0
          ? `Merchants already unlocked in previous days of this vault (in order): [${previousSlugs.join(", ")}]. Most recent: "${lastSlug}". IMPORTANT: Vary surprises across days—do NOT repeat "${lastSlug}" back-to-back since the other whitelisted merchant fits within the daily limit.`
          : `No previous days have been unlocked in this vault yet.`;

      const prompt = [
        `You are the AI Gift Curator for Smart Gift Vaults.`,
        `Choose EXACTLY one of these two whitelisted merchants within the daily limit for ${recipient}: "coffee" (Specialty Coffee, 3 XLM) or "poem" (AI Love Letter & Poem, 4 XLM).`,
        prefs
          ? `Recipient preferences: "${prefs}".`
          : `No specific preferences provided.`,
        historyNote,
        `Respond ONLY with valid JSON in this exact format: {"slug":"coffee"|"poem","reasoning":"short concise reason in natural English"}`,
      ].join(" ");

      const response = await ai.models.generateContent({
        model,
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
              `Selected ${parsed.slug} based on ${recipient}'s preferences.`,
            decidedBy: "gemini",
          };
        }
      }
      console.warn(
        `[Gemini][curator] Unexpected response format (model=${model}): ${raw.slice(0, 200)}`
      );
    } catch (err) {
      console.error(
        `[Gemini][curator] API call failed (model=${model}):`,
        err instanceof Error ? err.message : err
      );
    }
  }

  // Deterministic fallback with back-to-back variety
  if (lastSlug === "poem") {
    return {
      slug: "coffee",
      reasoning: `Selected Specialty Coffee (3 XLM) to vary today's surprise after a previous AI Love Letter & Poem for ${recipient}.`,
      decidedBy: "deterministic",
    };
  }
  if (lastSlug === "coffee") {
    return {
      slug: "poem",
      reasoning: `Selected AI Love Letter & Poem (4 XLM) to vary today's surprise after a previous Specialty Coffee for ${recipient}.`,
      decidedBy: "deterministic",
    };
  }

  const lower = prefs.toLowerCase();
  if (
    lower.includes("poem") ||
    lower.includes("letter") ||
    lower.includes("note") ||
    lower.includes("romantic") ||
    lower.includes("poema") ||
    lower.includes("carta")
  ) {
    return {
      slug: "poem",
      reasoning: `Selected AI Love Letter & Poem (4 XLM) because ${recipient}'s preferences highlight heartfelt written surprises.`,
      decidedBy: "deterministic",
    };
  }

  return {
    slug: "coffee",
    reasoning: `Selected Specialty Coffee (3 XLM) as a warm, thoughtful daily treat well within the daily vault limit for ${recipient}.`,
    decidedBy: "deterministic",
  };
}
