"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/components/wallet/WalletProvider";
import {
  type AssetSymbol,
  MAX_FEE_BPS,
  USDC_TESTNET_ISSUER,
  getSupportedAssets,
} from "@/lib/stellar/assets";
import { VAULT_PROFILES, type VaultProfile } from "@/lib/vaults/profiles";

interface PublicMerchant {
  slug: string;
  name: string;
  description: string;
  amountXlm: string;
  address: string;
  whitelistedInDemo: boolean;
}

const OCCASIONS = [
  "Advent Calendar",
  "Birthday",
  "Anniversary",
  "Team Stipend",
  "AI Agent Budget",
  "Travel / Allowance",
];

const DEFAULT_TREASURY =
  process.env.NEXT_PUBLIC_TREASURY_ADDRESS?.trim() ||
  "GCNKG3TOB4VJZ3JASTENQIPO4NPTCLAYVORQHW4AUFFCL3LFLGIBQTAC";

export default function CreateVaultPage() {
  const router = useRouter();
  const { address, connect, signTransaction } = useWallet();
  const supportedAssets = getSupportedAssets();

  const [merchants, setMerchants] = useState<PublicMerchant[]>([]);
  const [vaultProfile, setVaultProfile] = useState<VaultProfile>("gift");
  const [assetSymbol, setAssetSymbol] = useState<AssetSymbol>("XLM");
  const [feeBps, setFeeBps] = useState<number>(100);
  const [treasuryAddress, setTreasuryAddress] =
    useState<string>(DEFAULT_TREASURY);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([
    "poem",
    "ai-credits",
    "depin-data",
    "coffee",
    "dessert",
    "streaming",
    "luxury",
  ]);

  const [title, setTitle] = useState("Couples' Gift Vault");
  const [occasion, setOccasion] = useState(OCCASIONS[0]);
  const [senderName, setSenderName] = useState("Alex");
  const [recipientName, setRecipientName] = useState("Maya");
  const [preferences, setPreferences] = useState(
    "Specialty coffee, handwritten romantic notes, and thoughtful daily surprises."
  );
  const [totalDays, setTotalDays] = useState(12);
  const [dailyLimitXlm, setDailyLimitXlm] = useState("40");
  const [initialDepositXlm, setInitialDepositXlm] = useState("480");

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.merchants)) {
          setMerchants(
            data.merchants.filter((m: PublicMerchant) => m.slug !== "shady")
          );
        }
        if (typeof data.treasuryAddress === "string") {
          setTreasuryAddress(data.treasuryAddress);
        }
        if (typeof data.defaultFeeBps === "number") {
          setFeeBps(data.defaultFeeBps);
        }
      })
      .catch(() => {});
  }, []);

  function applyProfile(next: VaultProfile) {
    setVaultProfile(next);
    const cfg = VAULT_PROFILES[next];
    setTitle(cfg.demoTitle.replace(" — Live Demo", ""));
    setOccasion(cfg.occasion);
    setSenderName(cfg.senderName);
    setRecipientName(cfg.recipientName);
    setPreferences(cfg.preferences);
  }

  function toggleMerchant(slug: string) {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  async function handleWalletCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (selectedSlugs.length === 0) {
      setError("Select at least one whitelisted merchant.");
      return;
    }

    setSubmitting(true);
    try {
      const ownerAddress = address ?? (await connect());
      if (!ownerAddress) {
        throw new Error("Connect your Stellar wallet to sign this transaction.");
      }

      const whitelist = Array.from(
        new Set(
          merchants
            .filter((m) => selectedSlugs.includes(m.slug))
            .map((m) => m.address)
        )
      );

      setStatusMsg("1/3 · Simulating create_vault on Soroban Testnet…");
      const prepRes = await fetch("/api/vaults/prepare-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerAddress,
          initialDepositXlm,
          dailyLimitXlm,
          totalDays,
          whitelist,
          assetSymbol,
          feeBps,
          treasury: treasuryAddress,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        throw new Error(prepData.message || "Failed to prepare transaction");
      }

      setStatusMsg("2/3 · Waiting for signature in your Stellar Wallet…");
      const signedXdr = await signTransaction(prepData.xdr);

      setStatusMsg("3/3 · Submitting to Testnet and confirming ledger…");
      const subRes = await fetch("/api/vaults/submit-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signedXdr,
          metadata: {
            title,
            occasion,
            senderName,
            recipientName,
            preferences,
            ownerAddress,
          },
        }),
      });
      const subData = await subRes.json();
      if (!subRes.ok) {
        throw new Error(subData.message || "Failed to submit transaction");
      }

      router.push(`/vault/${subData.vaultId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
      setStatusMsg(null);
    }
  }

  async function handleDemoFallback() {
    setError(null);
    setSubmitting(true);
    setStatusMsg("Creating sponsored demo vault on Testnet (480 XLM)…");
    try {
      const res = await fetch("/api/demo/create-vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultProfile }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to create demo vault");
      }
      router.push(`/vault/${data.vaultId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
      setStatusMsg(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400/90">
          New Soroban Vault
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-stone-50 sm:text-4xl">
          Configure Your Gift Vault
        </h1>
        <p className="mt-2 text-sm text-stone-400">
          Set immutable on-chain rules on Testnet: initial XLM deposit, daily
          cap, duration, and whitelisted merchants.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleWalletCreate(e)}
        className="space-y-6 rounded-3xl border border-stone-800 bg-[#14110f] p-6 sm:p-8"
      >
        {/* Vault Profile Selector */}
        <div>
          <label className="block text-xs font-medium text-stone-300">
            Vault Profile
          </label>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {(["gift", "stipend", "agent"] as VaultProfile[]).map((p) => {
              const active = vaultProfile === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyProfile(p)}
                  className={`rounded-2xl border px-3.5 py-2.5 text-left transition ${
                    active
                      ? "border-amber-500/60 bg-amber-500/10 text-amber-200"
                      : "border-stone-800 bg-stone-950/70 text-stone-300 hover:border-stone-700"
                  }`}
                >
                  <span className="block text-xs font-semibold">
                    {VAULT_PROFILES[p].label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Asset SAC Selector & Protocol Fee */}
        <div className="grid gap-4 rounded-2xl border border-stone-800/90 bg-stone-950/60 p-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-stone-300">
              Settlement Asset (Soroban SAC)
            </label>
            <div className="mt-2 flex gap-2">
              {supportedAssets.map((asset) => {
                const active = assetSymbol === asset.symbol;
                return (
                  <button
                    key={asset.symbol}
                    type="button"
                    onClick={() => setAssetSymbol(asset.symbol)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                        : "border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {asset.symbol}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 truncate font-mono text-[10px] text-stone-500">
              SAC: {supportedAssets.find((a) => a.symbol === assetSymbol)?.sacId}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-stone-300">
                Protocol Fee (0–{MAX_FEE_BPS} bps)
              </label>
              <span className="font-mono text-[11px] text-amber-300">
                {(feeBps / 100).toFixed(2)}%
              </span>
            </div>
            <input
              type="number"
              min={0}
              max={MAX_FEE_BPS}
              step={10}
              value={feeBps}
              onChange={(e) =>
                setFeeBps(
                  Math.max(0, Math.min(MAX_FEE_BPS, Number(e.target.value) || 0))
                )
              }
              className="mt-2 w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100 outline-none focus:border-amber-500/60"
            />
            <p className="mt-1.5 truncate font-mono text-[10px] text-stone-500">
              Treasury: {treasuryAddress}
            </p>
          </div>

          {assetSymbol === "USDC" && (
            <div className="sm:col-span-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-200">
              <strong>Testnet USDC Trustline Required:</strong> Owner,
              merchants, and treasury accounts must hold a Circle Testnet USDC
              trustline (issuer{" "}
              <code className="font-mono">{USDC_TESTNET_ISSUER.slice(0, 8)}…{USDC_TESTNET_ISSUER.slice(-6)}</code>
              ) before creating or settling a USDC vault.
            </div>
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-300">
              Vault Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              Occasion
            </label>
            <select
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            >
              {OCCASIONS.map((occ) => (
                <option key={occ} value={occ}>
                  {occ}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              Duration in Days (1–32)
            </label>
            <input
              type="number"
              min={1}
              max={32}
              required
              value={totalDays}
              onChange={(e) => setTotalDays(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              From (Sender)
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              To (Recipient)
            </label>
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-300">
              Recipient Preferences (guides the AI Curator)
            </label>
            <textarea
              rows={2}
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              Daily Limit ({assetSymbol})
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={dailyLimitXlm}
              onChange={(e) => setDailyLimitXlm(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 font-mono text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300">
              Initial Deposit ({assetSymbol})
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={initialDepositXlm}
              onChange={(e) => setInitialDepositXlm(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 font-mono text-sm text-stone-100 outline-none focus:border-amber-500/60"
            />
          </div>
        </div>

        {/* Whitelist checkboxes */}
        <div>
          <label className="block text-xs font-medium text-stone-300">
            Authorized Merchants (On-Chain Whitelist)
          </label>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
            {merchants.map((m) => {
              const checked = selectedSlugs.includes(m.slug);
              return (
                <button
                  key={m.slug}
                  type="button"
                  onClick={() => toggleMerchant(m.slug)}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                    checked
                      ? "border-amber-500/60 bg-amber-500/10"
                      : "border-stone-800 bg-stone-950/70 hover:border-stone-700"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-xs font-semibold text-stone-100">
                      {m.name}
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        checked
                          ? "border-amber-400 bg-amber-400 text-stone-950"
                          : "border-stone-600"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                  </div>
                  <span className="mt-1 font-mono text-[11px] text-amber-300">
                    {m.amountXlm} XLM
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Transparent trust model note */}
        <div className="flex gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs leading-relaxed text-amber-100/90">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            By funding this vault, you authorize the AI agent to spend up to the
            daily limit at any whitelisted merchant, once per 24-hour window. You
            can pause the vault or withdraw the remaining balance anytime from
            your owner wallet.
          </p>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {statusMsg}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-6 py-3 text-sm font-semibold text-stone-950 transition hover:brightness-105 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wallet className="h-4 w-4" />
            )}
            {address ? "Sign & Create Vault" : "Connect Wallet & Create"}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleDemoFallback()}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-stone-700 bg-stone-900 px-5 py-3 text-xs font-medium text-stone-200 transition hover:border-amber-500/50 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            Create Sponsored Demo Vault (No Extension)
          </button>
        </div>
      </form>
    </div>
  );
}
