"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Sparkles, Wallet } from "lucide-react";
import { type VaultProfile } from "@/lib/vaults/profiles";

const PROFILE_PILLS: Array<{
  id: VaultProfile;
  label: string;
  sublabel: string;
}> = [
  { id: "gift", label: "Gift Vault", sublabel: "B2C Gifting" },
  { id: "stipend", label: "Team Stipend", sublabel: "B2B Perks" },
  { id: "agent", label: "AI Agent Budget", sublabel: "HTTP 402" },
];

export function LandingHeroActions() {
  const router = useRouter();
  const [selectedProfile, setSelectedProfile] = useState<VaultProfile>("gift");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDemoCreate() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/create-vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultProfile: selectedProfile }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to create demo vault");
      }
      router.push(`/vault/${data.vaultId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setCreating(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-stone-800 bg-stone-950/80 p-1.5">
        {PROFILE_PILLS.map((pill) => {
          const active = selectedProfile === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              disabled={creating}
              onClick={() => setSelectedProfile(pill.id)}
              className={`rounded-xl px-3.5 py-1.5 text-left transition ${
                active
                  ? "border border-amber-500/50 bg-amber-500/15 text-amber-200 shadow-sm"
                  : "border border-transparent text-stone-400 hover:text-stone-200"
              }`}
            >
              <span className="block text-xs font-semibold">{pill.label}</span>
              <span className="block text-[10px] text-stone-400">
                {pill.sublabel}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void handleDemoCreate()}
          disabled={creating}
          className="inline-flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-400 px-7 py-3.5 text-sm font-semibold text-stone-950 shadow-[0_0_32px_-6px_rgba(245,158,11,0.55)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {creating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Deploying live {PROFILE_PILLS.find((p) => p.id === selectedProfile)?.label} on Testnet…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Try Demo Mode (Judges — 1-Click on Testnet)
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        <Link
          href="/create"
          className="inline-flex items-center justify-center gap-2 rounded-full border border-stone-700 bg-stone-900/70 px-6 py-3.5 text-sm font-medium text-stone-100 transition hover:border-amber-500/50 hover:bg-stone-900"
        >
          <Wallet className="h-4 w-4 text-amber-300" />
          Create My Vault with Wallet
        </Link>
      </div>

      {creating && (
        <p className="text-xs text-amber-200/80">
          Signing <code className="font-mono">create_vault</code> with{" "}
          <code className="font-mono">sponsor</code> on Testnet and unlocking
          Days 1–3 for immediate evaluation…
        </p>
      )}

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      )}
    </div>
  );
}
