"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coffee,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  Pause,
  Play,
  Sparkles,
  Ticket,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { computeFeeSplit } from "@/lib/stellar/assets";
import { stroopsToXlm } from "@/lib/stellar/format";
import { VAULT_PROFILES, normalizeVaultProfile } from "@/lib/vaults/profiles";
import { OnChainInspector } from "./OnChainInspector";
import type { UnlockedDayItem, VaultBundle } from "./types";

const SECONDS_PER_DAY = 86_400;

function formatRemainingTime(seconds: number): string {
  if (seconds <= 0) return "Available now";
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function VaultDashboard({ vaultId }: { vaultId: number }) {
  const { address, signTransaction } = useWallet();

  const [bundle, setBundle] = useState<VaultBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<"calendar" | "inspector">(
    "calendar"
  );
  const [selectedChoice, setSelectedChoice] = useState<
    Record<
      number,
      | "auto"
      | "poem"
      | "ai-credits"
      | "depin-data"
      | "coffee"
      | "dessert"
      | "streaming"
    >
  >({});
  const [openingDay, setOpeningDay] = useState<number | null>(null);
  const [openStep, setOpenStep] = useState<number>(0);
  const [openError, setOpenError] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);

  const loadVault = useCallback(async () => {
    try {
      const res = await fetch(`/api/vaults/${vaultId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Vault #${vaultId} not found`);
      }
      setBundle(data as VaultBundle);
      setFetchError(null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [vaultId]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  async function handleOpenDay(dayIndex: number) {
    if (!bundle) return;
    setOpeningDay(dayIndex);
    setOpenStep(1);
    setOpenError(null);

    const stepTimer1 = setTimeout(() => setOpenStep(2), 900);
    const stepTimer2 = setTimeout(() => setOpenStep(3), 2200);

    try {
      const choice = selectedChoice[dayIndex] ?? "auto";
      const res = await fetch("/api/agent/open-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vaultId: bundle.vault.vaultId,
          dayIndex,
          recipientName: bundle.metadata?.recipientName ?? undefined,
          preferences: bundle.metadata?.preferences ?? undefined,
          forcedMerchantSlug: choice === "auto" ? undefined : choice,
          vaultProfile: normalizeVaultProfile(bundle.metadata?.occasion),
        }),
      });
      const data = await res.json();
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      if (!res.ok || data.blocked) {
        setOpenError(
          data.errorName
            ? `Blocked by Soroban (${data.errorName}): ${data.rawSimulationError || ""}`
            : data.message || "Failed to open day"
        );
        await loadVault();
        return;
      }

      setOpenStep(4);
      await loadVault();
    } catch (err) {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setOpenError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpeningDay(null);
      setOpenStep(0);
    }
  }

  async function handleAdminAction(
    action: "set_paused" | "withdraw_remaining",
    paused?: boolean
  ) {
    if (!bundle || !address) return;
    setAdminBusy(true);
    setOpenError(null);
    try {
      const prepRes = await fetch(
        `/api/vaults/${bundle.vault.vaultId}/prepare-admin`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ownerAddress: address,
            action,
            paused,
          }),
        }
      );
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        throw new Error(prepData.message || "Failed to prepare admin action");
      }

      const signedXdr = await signTransaction(prepData.xdr);

      const subRes = await fetch(
        `/api/vaults/${bundle.vault.vaultId}/submit-admin`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signedXdr, action }),
        }
      );
      const subData = await subRes.json();
      if (!subRes.ok) {
        throw new Error(subData.message || "Failed to submit admin action");
      }

      await loadVault();
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdminBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-7xl items-center justify-center px-4 py-24 text-sm text-stone-400">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-amber-400" />
        Reading live on-chain state from Stellar Testnet…
      </div>
    );
  }

  if (fetchError || !bundle) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20">
        <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-5 w-5" />
            Unable to load Vault #{vaultId}
          </div>
          <p className="mt-2 text-xs text-rose-200/80">{fetchError}</p>
        </div>
      </div>
    );
  }

  const { vault, metadata, unlockedDays } = bundle;
  const vaultProfile = normalizeVaultProfile(metadata?.occasion);
  const profileLabel = VAULT_PROFILES[vaultProfile].label;
  const assetSymbol = vault.assetSymbol ?? "XLM";
  const feeBps = vault.feeBps ?? 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const unlockedWindowCount =
    nowSec >= vault.startTimestamp
      ? Math.min(
          vault.totalDays,
          Math.floor((nowSec - vault.startTimestamp) / SECONDS_PER_DAY) + 1
        )
      : 0;

  const unlockedMap = new Map<number, UnlockedDayItem>(
    unlockedDays.map((d) => [d.dayIndex, d])
  );
  const openedCount = Array.from({ length: vault.totalDays }).filter(
    (_, i) => (vault.claimedMask & (1 << i)) !== 0
  ).length;
  const isOwner = Boolean(address && address === vault.owner);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <div className="rounded-3xl border border-stone-800 bg-gradient-to-br from-[#191410] via-[#14110f] to-[#110e0c] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-xs font-medium text-amber-200">
                {profileLabel}
              </span>
              <span className="rounded-full border border-stone-700 bg-stone-900 px-2.5 py-0.5 font-mono text-[11px] font-medium text-stone-200">
                {assetSymbol}
              </span>
              <span className="rounded-full border border-amber-500/25 bg-amber-500/5 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-300">
                {(feeBps / 100).toFixed(2)}% Fee
              </span>
              <span className="font-mono text-xs text-stone-400">
                Vault #{vault.vaultId}
              </span>
              {vault.paused ? (
                <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                  Paused
                </span>
              ) : (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  Active
                </span>
              )}
            </div>

            <h1 className="mt-3 font-serif text-3xl font-semibold text-stone-50 sm:text-4xl">
              {metadata?.title || `Smart Gift Vault #${vault.vaultId}`}
            </h1>

            <p className="mt-1.5 text-sm text-stone-300">
              {metadata?.recipientName
                ? `For ${metadata.recipientName}`
                : "Programmable surprise calendar"}
              {metadata?.senderName ? ` · From ${metadata.senderName}` : ""}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-stone-400">
                On-Chain Balance
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-amber-300">
                {vault.remainingBalanceXlm} {assetSymbol}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-stone-400">
                Daily Limit
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-stone-100">
                {vault.dailyLimitXlm} {assetSymbol}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-stone-400">
                Days Opened
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-stone-100">
                {openedCount}/{vault.totalDays}
              </p>
            </div>
          </div>
        </div>

        {isOwner && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-stone-800/80 pt-4">
            <span className="text-xs text-amber-200/80">
              Owner Controls (Connected Wallet):
            </span>
            <button
              type="button"
              disabled={adminBusy}
              onClick={() =>
                void handleAdminAction("set_paused", !vault.paused)
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-stone-200 transition hover:border-amber-500/50 disabled:opacity-50"
            >
              {vault.paused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Resume Vault
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" />
                  Pause Vault
                </>
              )}
            </button>

            <button
              type="button"
              disabled={adminBusy || Number(vault.remainingBalanceXlm) <= 0}
              onClick={() => void handleAdminAction("withdraw_remaining")}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-45"
            >
              <Wallet className="h-3.5 w-3.5" />
              Withdraw Remaining Balance
            </button>
          </div>
        )}
      </div>

      {/* Mobile Tabs */}
      <div className="mt-6 flex gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("calendar")}
          className={`flex-1 rounded-xl border py-2.5 text-xs font-semibold ${
            mobileTab === "calendar"
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
              : "border-stone-800 bg-stone-900 text-stone-400"
          }`}
        >
          Calendar ({openedCount}/{vault.totalDays})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("inspector")}
          className={`flex-1 rounded-xl border py-2.5 text-xs font-semibold ${
            mobileTab === "inspector"
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
              : "border-stone-800 bg-stone-900 text-stone-400"
          }`}
        >
          On-Chain Inspector
        </button>
      </div>

      {/* 4-Step Live Stepper while opening */}
      {openingDay !== null && (
        <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <Loader2 className="h-4 w-4 animate-spin" />
            Unlocking Day {openingDay + 1} live on Stellar Testnet…
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            {[
              "1. AI Agent selects",
              "2. HTTP 402 + request_id",
              "3. Soroban settles XLM",
              "4. RPC verification & delivery",
            ].map((label, idx) => {
              const stepNum = idx + 1;
              const active = openStep === stepNum;
              const done = openStep > stepNum;
              return (
                <div
                  key={label}
                  className={`rounded-xl border px-3 py-2 text-[11px] font-medium transition ${
                    done
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : active
                        ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                        : "border-stone-800 bg-stone-950/50 text-stone-500"
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {openError && (
        <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-all">{openError}</span>
        </div>
      )}

      {/* Main 2-column layout */}
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_390px]">
        {/* Main Column: Interactive Calendar */}
        <section
          className={mobileTab === "calendar" ? "block" : "hidden lg:block"}
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: vault.totalDays }).map((_, dayIndex) => {
              const isClaimed = (vault.claimedMask & (1 << dayIndex)) !== 0;
              const isTimeUnlocked = dayIndex < unlockedWindowCount;
              const unlockedRecord = unlockedMap.get(dayIndex);
              const unlockAt = vault.startTimestamp + dayIndex * SECONDS_PER_DAY;
              const secondsLeft = unlockAt - nowSec;

              if (isClaimed) {
                return (
                  <div
                    key={dayIndex}
                    className="animate-unlock flex flex-col justify-between rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-[#171b16] to-[#12110f] p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-serif text-xl font-semibold text-stone-100">
                          Day {dayIndex + 1}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Unlocked
                        </span>
                      </div>

                      {unlockedRecord ? (
                        <div className="mt-3 space-y-2.5">
                          <p className="text-xs font-semibold text-amber-200">
                            {unlockedRecord.surprisePayload.title ||
                              "Surprise unlocked"}
                          </p>
                          <p className="whitespace-pre-line text-xs leading-relaxed text-stone-300">
                            {unlockedRecord.surprisePayload.content}
                          </p>
                          {unlockedRecord.surprisePayload.voucherCode && (
                            <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] font-semibold text-amber-200">
                              <Ticket className="h-3.5 w-3.5 shrink-0" />
                              {unlockedRecord.surprisePayload.voucherCode}
                            </div>
                          )}
                          {unlockedRecord.agentReasoning && (
                            <p className="rounded-xl bg-stone-950/70 p-2.5 text-[11px] italic text-stone-400">
                              AI: &ldquo;{unlockedRecord.agentReasoning}&rdquo;
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-stone-400">
                          Day claimed on-chain (sync RPC events to inspect
                          settlement details).
                        </p>
                      )}
                    </div>

                    {unlockedRecord?.txHash && (() => {
                      const split = computeFeeSplit(
                        BigInt(unlockedRecord.amountStroops),
                        feeBps
                      );
                      const grossStr = stroopsToXlm(split.grossStroops);
                      const merchantStr = stroopsToXlm(split.merchantStroops);
                      const feeStr = stroopsToXlm(split.feeStroops);
                      return (
                        <div className="mt-4 space-y-2 border-t border-stone-800/80 pt-3 text-[11px]">
                          {feeBps > 0 && (
                            <p className="font-mono text-[10px] text-emerald-300/90">
                              {grossStr} {assetSymbol} → {merchantStr} merchant +{" "}
                              {feeStr} treasury ({(feeBps / 100).toFixed(2)}%)
                            </p>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-stone-400">
                              {grossStr} {assetSymbol}
                            </span>
                            <a
                              href={`https://stellar.expert/explorer/testnet/tx/${unlockedRecord.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-amber-300 hover:underline"
                            >
                              Stellar.expert
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              }

              if (isTimeUnlocked) {
                const choice = selectedChoice[dayIndex] ?? "auto";
                return (
                  <div
                    key={dayIndex}
                    className="flex flex-col justify-between rounded-3xl border border-amber-500/40 bg-gradient-to-b from-[#1e1711] to-[#14110f] p-5 shadow-[0_0_28px_-14px_rgba(245,158,11,0.45)]"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-serif text-xl font-semibold text-amber-100">
                          Day {dayIndex + 1}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          <Gift className="h-3 w-3" />
                          Available
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-stone-300">
                        Window active. The AI agent will negotiate via HTTP 402
                        and settle on Soroban.
                      </p>

                      <select
                        value={choice}
                        onChange={(e) =>
                          setSelectedChoice((prev) => ({
                            ...prev,
                            [dayIndex]: e.target.value as
                              | "auto"
                              | "poem"
                              | "ai-credits"
                              | "depin-data"
                              | "coffee"
                              | "dessert"
                              | "streaming",
                          }))
                        }
                        className="mt-3 w-full rounded-xl border border-stone-700 bg-stone-950/90 px-3 py-2 text-xs text-stone-200 outline-none focus:border-amber-500/60"
                      >
                        <option value="auto">Let AI Agent Choose</option>
                        <option value="poem">
                          AI Love Letter &amp; Card (5 XLM)
                        </option>
                        <option value="ai-credits">
                          AI Compute Token Pack (12 XLM)
                        </option>
                        <option value="depin-data">
                          DePIN 1GB eSIM / Storage (16 XLM)
                        </option>
                        <option value="coffee">
                          Specialty Coffee Voucher (28 XLM)
                        </option>
                        <option value="dessert">
                          Artisan Dessert Voucher (32 XLM)
                        </option>
                        <option value="streaming">
                          Digital Movie / Indie Pass (40 XLM)
                        </option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={openingDay !== null || vault.paused}
                      onClick={() => void handleOpenDay(dayIndex)}
                      className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-2.5 text-xs font-semibold text-stone-950 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {openingDay === dayIndex ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Unlocking…
                        </>
                      ) : choice === "coffee" ? (
                        <>
                          <Coffee className="h-3.5 w-3.5" />
                          {VAULT_PROFILES[vaultProfile].actionLabel}
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          {VAULT_PROFILES[vaultProfile].actionLabel}
                        </>
                      )}
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={dayIndex}
                  className="flex flex-col justify-between rounded-3xl border border-stone-800/70 bg-[#110f0d] p-5 opacity-75"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-serif text-xl font-semibold text-stone-400">
                        Day {dayIndex + 1}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-stone-800 bg-stone-900 px-2.5 py-0.5 text-[10px] font-medium text-stone-400">
                        <Lock className="h-3 w-3" />
                        Locked
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-stone-500">
                      Protected by Soroban time-lock enforcement (
                      <code className="font-mono">DayLocked</code>).
                    </p>
                  </div>

                  <div className="mt-4 border-t border-stone-800/60 pt-3 font-mono text-[11px] text-stone-400">
                    Unlocks in {formatRemainingTime(secondsLeft)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Side Column: On-Chain Inspector */}
        <div
          className={mobileTab === "inspector" ? "block" : "hidden lg:block"}
        >
          <OnChainInspector
            bundle={bundle}
            unlockedWindowCount={unlockedWindowCount}
            onRefresh={loadVault}
          />
        </div>
      </div>
    </div>
  );
}
