import type { MerchantSlug } from "@/lib/merchants/catalog";

export type VaultProfile = "gift" | "stipend" | "agent";

export interface VaultProfileConfig {
  id: VaultProfile;
  label: string;
  demoTitle: string;
  occasion: string;
  senderName: string;
  recipientName: string;
  preferences: string;
  preferredSlugs: MerchantSlug[];
  curatorContext: string;
  actionLabel: string;
}

export const VAULT_PROFILES: Record<VaultProfile, VaultProfileConfig> = {
  gift: {
    id: "gift",
    label: "Programmable Gift Vault",
    demoTitle: "Couples' Advent Gift Vault — Live Demo",
    occasion: "Advent Calendar",
    senderName: "Alex",
    recipientName: "Maya",
    preferences:
      "Specialty espresso in the morning, handwritten romantic notes, artisan desserts, and indie cinema nights.",
    preferredSlugs: ["poem", "coffee", "dessert", "streaming", "ai-credits", "depin-data"],
    curatorContext:
      "Curating thoughtful lifestyle gifts and romantic surprises for a partner.",
    actionLabel: "Open Surprise with AI Agent",
  },
  stipend: {
    id: "stipend",
    label: "Corporate Team Stipend",
    demoTitle: "Engineering Team Perk Stipend — Live Demo",
    occasion: "Team Stipend",
    senderName: "People Ops",
    recipientName: "Jordan (Remote Engineer)",
    preferences:
      "Morning specialty coffee, artisan afternoon treats, AI compute credits for side projects, and evening indie film passes.",
    preferredSlugs: ["coffee", "dessert", "ai-credits", "streaming", "depin-data", "poem"],
    curatorContext:
      "Allocating daily remote-workplace perks and productivity stipends within the company policy cap.",
    actionLabel: "Claim Perk with AI Agent",
  },
  agent: {
    id: "agent",
    label: "AI Agent HTTP 402 Budget",
    demoTitle: "Autonomous Research Agent Budget — Live Demo",
    occasion: "AI Agent Budget",
    senderName: "Treasury Controller",
    recipientName: "Research Agent #04",
    preferences:
      "Prioritize LLM compute token packs, DePIN 1GB eSIM/storage passes, and automated micro-task procurements.",
    preferredSlugs: ["ai-credits", "depin-data", "coffee", "streaming", "dessert", "poem"],
    curatorContext:
      "Procuring autonomous machine-to-machine HTTP 402 resources (compute, connectivity, data) within strict on-chain spend limits.",
    actionLabel: "Execute AI Agent Payment",
  },
};

export function isValidVaultProfile(val: unknown): val is VaultProfile {
  return val === "gift" || val === "stipend" || val === "agent";
}

export function normalizeVaultProfile(val?: string | null): VaultProfile {
  if (val === "stipend" || val === "agent" || val === "gift") {
    return val;
  }
  const lower = (val ?? "").toLowerCase();
  if (lower.includes("stipend") || lower.includes("corporate") || lower.includes("team")) {
    return "stipend";
  }
  if (lower.includes("agent") || lower.includes("budget") || lower.includes("402")) {
    return "agent";
  }
  return "gift";
}
