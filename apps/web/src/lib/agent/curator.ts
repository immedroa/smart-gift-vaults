import { GoogleGenAI } from "@google/genai";
import {
  ALL_MERCHANT_SLUGS,
  CURATABLE_MERCHANT_SLUGS,
  MerchantSlug,
} from "@/lib/merchants/catalog";
import { VAULT_PROFILES, type VaultProfile } from "@/lib/vaults/profiles";

export interface CuratorDecision {
  slug: MerchantSlug;
  reasoning: string;
  decidedBy: "forced" | "gemini" | "deterministic";
}

const VALID_SLUGS = new Set<string>(ALL_MERCHANT_SLUGS);
const CURATABLE_SET = new Set<string>(CURATABLE_MERCHANT_SLUGS);

export async function chooseMerchant(input: {
  recipientName?: string;
  preferences?: string;
  forcedMerchantSlug?: string;
  previousMerchantSlugs?: string[];
  vaultProfile?: VaultProfile;
}): Promise<CuratorDecision> {
  if (input.forcedMerchantSlug && VALID_SLUGS.has(input.forcedMerchantSlug)) {
    return {
      slug: input.forcedMerchantSlug as MerchantSlug,
      reasoning: `Merchant explicitly selected for testing/inspection: ${input.forcedMerchantSlug}.`,
      decidedBy: "forced",
    };
  }

  const profile = VAULT_PROFILES[input.vaultProfile ?? "gift"];
  const prefs = input.preferences?.trim() || profile.preferences;
  const recipient = input.recipientName?.trim() || profile.recipientName;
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
          ? `Merchants already unlocked in previous days of this vault (in order): [${previousSlugs.join(", ")}]. Most recent: "${lastSlug}". IMPORTANT: Vary purchases across days—do NOT repeat "${lastSlug}" back-to-back and prefer unused merchants from the list.`
          : `No previous days have been unlocked in this vault yet.`;

      const prompt = [
        `You are the AI Curator for Smart Gift Vaults (Profile: ${profile.label}).`,
        `Context: ${profile.curatorContext}`,
        `Choose EXACTLY one of these 6 whitelisted merchants within the daily limit for ${recipient}:`,
        `"poem" (AI Love Letter & Custom Card, 5 units),`,
        `"ai-credits" (AI Compute Token Pack, 12 units),`,
        `"depin-data" (DePIN 1GB eSIM / Storage Pass, 16 units),`,
        `"coffee" (Specialty Coffee Voucher, 28 units),`,
        `"dessert" (Artisan Dessert Voucher, 32 units),`,
        `"streaming" (Digital Movie Rental / Indie Pass, 40 units).`,
        prefs
          ? `Preferences: "${prefs}".`
          : `No specific preferences provided.`,
        historyNote,
        `Respond ONLY with valid JSON in this exact format: {"slug":"poem"|"ai-credits"|"depin-data"|"coffee"|"dessert"|"streaming","reasoning":"short concise reason in natural English"}`,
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
        if (parsed.slug && CURATABLE_SET.has(parsed.slug)) {
          return {
            slug: parsed.slug as MerchantSlug,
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

  // Deterministic fallback: prefer an unused merchant ordered by vault profile
  const used = new Set(previousSlugs);
  const orderedSlugs =
    profile.preferredSlugs.length > 0
      ? profile.preferredSlugs
      : CURATABLE_MERCHANT_SLUGS;
  const nextUnused = orderedSlugs.find(
    (s) => !used.has(s) && s !== lastSlug
  );
  if (nextUnused) {
    return {
      slug: nextUnused,
      reasoning: `Selected ${nextUnused} (${profile.label}) for ${recipient} within the daily vault limit.`,
      decidedBy: "deterministic",
    };
  }

  const alternate =
    orderedSlugs.find((s) => s !== lastSlug) ?? "coffee";
  return {
    slug: alternate,
    reasoning: `Selected ${alternate} (${profile.label}) to vary today's purchase for ${recipient} within the daily limit.`,
    decidedBy: "deterministic",
  };
}
