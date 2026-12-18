"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { OnChainEventsResponse, VaultBundle } from "./types";

interface AttackFeedback {
  label: string;
  errorCode: number | null;
  errorName: string;
  details: string;
}

function shorten(val: string) {
  if (val.length <= 14) return val;
  return `${val.slice(0, 6)}…${val.slice(-6)}`;
}

export function OnChainInspector({
  bundle,
  unlockedWindowCount,
  onRefresh,
}: {
  bundle: VaultBundle;
  unlockedWindowCount: number;
  onRefresh: () => Promise<void>;
}) {
  const { vault, auditLogs, contractInfo, unlockedDays } = bundle;
  const assetSymbol = vault.assetSymbol ?? "XLM";
  const feeBps = vault.feeBps ?? contractInfo.defaultFeeBps ?? 100;
  const treasuryAddress =
    vault.treasury ?? contractInfo.treasuryAddress ?? "";

  const [runningAttack, setRunningAttack] = useState<string | null>(null);
  const [attackResult, setAttackResult] = useState<AttackFeedback | null>(null);
  const [syncingEvents, setSyncingEvents] = useState(false);
  const [rpcEventsData, setRpcEventsData] =
    useState<OnChainEventsResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const firstUnclaimedUnlockedDay = (() => {
    for (let i = 0; i < unlockedWindowCount; i++) {
      if ((vault.claimedMask & (1 << i)) === 0) return i;
    }
    return null;
  })();

  const firstLockedDay =
    unlockedWindowCount < vault.totalDays ? unlockedWindowCount : null;
  const firstClaimedDay = unlockedDays.length > 0 ? unlockedDays[0].dayIndex : null;

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function runSimulatedAttack(
    attackKey: string,
    label: string,
    dayIndex: number,
    forcedMerchantSlug: string
  ) {
    setRunningAttack(attackKey);
    setAttackResult(null);
    try {
      const res = await fetch("/api/agent/open-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vaultId: vault.vaultId,
          dayIndex,
          forcedMerchantSlug,
        }),
      });
      const data = await res.json();
      setAttackResult({
        label,
        errorCode: data.errorCode ?? null,
        errorName: data.errorName ?? "Blocked",
        details:
          data.rawSimulationError ||
          data.message ||
          "Simulation rejected by Soroban.",
      });
      await onRefresh();
    } catch (err) {
      setAttackResult({
        label,
        errorCode: null,
        errorName: "RequestError",
        details: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRunningAttack(null);
    }
  }

  async function runReplayAttack() {
    setRunningAttack("replay");
    setAttackResult(null);
    try {
      const res = await fetch("/api/agent/replay-attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultId: vault.vaultId }),
      });
      const data = await res.json();
      if (data.blocked) {
        setAttackResult({
          label: "Replay Attack (request_id)",
          errorCode: data.onChainReplay?.errorCode ?? 11,
          errorName: `${data.merchantReplay?.error ?? "RequestAlreadyUsed"} (HTTP ${data.merchantReplay?.status ?? 409}) · Soroban: ${data.onChainReplay?.errorName ?? "RequestAlreadyUsed"}`,
          details:
            data.onChainReplay?.rawSimulationError ||
            data.merchantReplay?.message ||
            "Rejected by anti-replay protection.",
        });
      } else {
        setAttackResult({
          label: "Replay Attack (request_id)",
          errorCode: null,
          errorName: data.error || "Info",
          details: data.message || "Could not complete replay attack.",
        });
      }
      await onRefresh();
    } catch (err) {
      setAttackResult({
        label: "Replay Attack (request_id)",
        errorCode: null,
        errorName: "RequestError",
        details: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRunningAttack(null);
    }
  }

  async function runFeeCapAttack() {
    setRunningAttack("feecap");
    setAttackResult(null);
    try {
      const res = await fetch("/api/agent/fee-cap-attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultId: vault.vaultId }),
      });
      const data = await res.json();
      setAttackResult({
        label: "Protocol Fee Cap (501 bps > 500 max)",
        errorCode: data.errorCode ?? 13,
        errorName: data.errorName ?? "InvalidFeeBps",
        details:
          data.rawSimulationError ||
          data.message ||
          "Rejected by Soroban MAX_FEE_BPS = 500 ceiling.",
      });
      await onRefresh();
    } catch (err) {
      setAttackResult({
        label: "Protocol Fee Cap (501 bps)",
        errorCode: null,
        errorName: "RequestError",
        details: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRunningAttack(null);
    }
  }

  async function handleSyncEvents() {
    setSyncingEvents(true);
    try {
      const res = await fetch(`/api/vaults/${vault.vaultId}/events`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.events)) {
        setRpcEventsData({
          events: data.events,
          totalGrossVolume: String(data.totalGrossVolume ?? "0"),
          totalMerchantPayout: String(data.totalMerchantPayout ?? "0"),
          totalProtocolRevenue: String(data.totalProtocolRevenue ?? "0"),
        });
      }
    } finally {
      setSyncingEvents(false);
    }
  }

  return (
    <aside className="space-y-5">
      {/* On-chain identity card */}
      <div className="rounded-3xl border border-stone-800 bg-[#14110f] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-400" />
            <h2 className="font-serif text-lg font-semibold text-stone-100">
              On-Chain Inspector
            </h2>
          </div>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
            Judges
          </span>
        </div>

        <dl className="mt-4 space-y-2.5 text-xs">
          {[
            {
              key: "contract",
              label: "Contract ID (v2)",
              value: contractInfo.contractId,
              href: contractInfo.explorerContractUrl,
            },
            {
              key: "sac",
              label: `Asset SAC (${assetSymbol})`,
              value: vault.token,
              href: `https://stellar.expert/explorer/testnet/contract/${vault.token}`,
            },
            ...(treasuryAddress
              ? [
                  {
                    key: "treasury",
                    label: `Treasury (${feeBps} bps / max 500)`,
                    value: treasuryAddress,
                    href: `https://stellar.expert/explorer/testnet/account/${treasuryAddress}`,
                  },
                ]
              : []),
            {
              key: "agent",
              label: "Authorized Agent",
              value: vault.agent,
              href: `https://stellar.expert/explorer/testnet/account/${vault.agent}`,
            },
          ].map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between rounded-xl border border-stone-800/80 bg-stone-950/70 px-3 py-2"
            >
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-stone-500">
                  {item.label}
                </dt>
                <dd className="font-mono text-stone-200">{shorten(item.value)}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText(item.key, item.value)}
                  className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-800 hover:text-stone-100"
                  title="Copy"
                >
                  {copiedKey === item.key ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg p-1.5 text-amber-300/80 transition hover:bg-stone-800 hover:text-amber-200"
                  title="Open in Stellar.expert"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </dl>
      </div>

      {/* Live Simulated Attacks */}
      <div className="rounded-3xl border border-stone-800 bg-[#14110f] p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          <h3 className="font-serif text-lg font-semibold text-stone-100">
            Live Simulated Attacks
          </h3>
        </div>
        <p className="mt-1 text-xs text-stone-400">
          Each button runs a live simulation against Soroban Testnet without
          spending fees when rejected.
        </p>

        <div className="mt-4 grid gap-2">
          <button
            type="button"
            disabled={runningAttack !== null || firstLockedDay === null}
            onClick={() =>
              firstLockedDay !== null &&
              void runSimulatedAttack(
                "locked",
                "Open Future Day",
                firstLockedDay,
                "coffee"
              )
            }
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              1. Open future day
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "locked" ? "Simulating…" : "DayLocked (#5)"}
            </span>
          </button>

          <button
            type="button"
            disabled={
              runningAttack !== null || firstUnclaimedUnlockedDay === null
            }
            onClick={() =>
              firstUnclaimedUnlockedDay !== null &&
              void runSimulatedAttack(
                "limit",
                "Exceed Daily Limit (200 XLM)",
                firstUnclaimedUnlockedDay,
                "luxury"
              )
            }
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              2. Exceed daily limit (200 XLM)
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "limit"
                ? "Simulating…"
                : "ExceedsDailyLimit (#8)"}
            </span>
          </button>

          <button
            type="button"
            disabled={
              runningAttack !== null || firstUnclaimedUnlockedDay === null
            }
            onClick={() =>
              firstUnclaimedUnlockedDay !== null &&
              void runSimulatedAttack(
                "shady",
                "Unapproved Merchant",
                firstUnclaimedUnlockedDay,
                "shady"
              )
            }
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              3. Unapproved merchant
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "shady"
                ? "Simulating…"
                : "MerchantNotWhitelisted (#10)"}
            </span>
          </button>

          <button
            type="button"
            disabled={runningAttack !== null || firstClaimedDay === null}
            onClick={() =>
              firstClaimedDay !== null &&
              void runSimulatedAttack(
                "claimed",
                "Re-claim Opened Day",
                firstClaimedDay,
                "coffee"
              )
            }
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              4. Re-claim opened day
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "claimed"
                ? "Simulating…"
                : firstClaimedDay === null
                  ? "Open 1 day first"
                  : "DayAlreadyClaimed (#6)"}
            </span>
          </button>

          <button
            type="button"
            disabled={runningAttack !== null || firstClaimedDay === null}
            onClick={() => void runReplayAttack()}
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              5. Replay attack (request_id)
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "replay"
                ? "Testing…"
                : firstClaimedDay === null
                  ? "Open 1 day first"
                  : "409 / RequestAlreadyUsed (#11)"}
            </span>
          </button>

          <button
            type="button"
            disabled={runningAttack !== null}
            onClick={() => void runFeeCapAttack()}
            className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/80 px-3.5 py-2.5 text-left text-xs transition hover:border-rose-500/40 disabled:opacity-45"
          >
            <span className="text-left font-medium text-stone-200">
              6. Exceed protocol fee cap (501 bps)
            </span>
            <span className="shrink-0 text-right font-mono text-[11px] text-rose-300">
              {runningAttack === "feecap"
                ? "Simulating…"
                : "InvalidFeeBps (#13)"}
            </span>
          </button>
        </div>

        {attackResult && (
          <div className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                Blocked:{" "}
                {attackResult.errorCode !== null
                  ? `Error(Contract, #${attackResult.errorCode}) `
                  : ""}
                {attackResult.errorName}
              </span>
            </div>
            <p className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-rose-100/80">
              {attackResult.details}
            </p>
          </div>
        )}
      </div>

      {/* Live Audit Log + RPC getEvents */}
      <div className="rounded-3xl border border-stone-800 bg-[#14110f] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-400" />
            <h3 className="font-serif text-lg font-semibold text-stone-100">
              On-Chain Audit Log
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleSyncEvents()}
            disabled={syncingEvents}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
          >
            {syncingEvents ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Radio className="h-3 w-3" />
            )}
            Sync RPC (getEvents)
          </button>
        </div>

        {rpcEventsData !== null && (
          <div className="mt-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
            <p className="font-medium text-emerald-200">
              Testnet <code className="font-mono">DayUnlocked</code> Events (
              {rpcEventsData.events.length}):
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-emerald-500/20 bg-stone-950/70 p-2 text-center">
              <div>
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Gross Volume
                </p>
                <p className="font-mono text-[11px] font-semibold text-stone-100">
                  {rpcEventsData.totalGrossVolume} {assetSymbol}
                </p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Merchants
                </p>
                <p className="font-mono text-[11px] font-semibold text-emerald-300">
                  {rpcEventsData.totalMerchantPayout} {assetSymbol}
                </p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Protocol Rev
                </p>
                <p className="font-mono text-[11px] font-semibold text-amber-300">
                  {rpcEventsData.totalProtocolRevenue} {assetSymbol}
                </p>
              </div>
            </div>
            {rpcEventsData.events.length === 0 ? (
              <p className="mt-2 text-[11px] text-stone-400">
                No DayUnlocked events emitted for this vault yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {rpcEventsData.events.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between font-mono text-[11px] text-stone-300"
                  >
                    <span>
                      Day {ev.dayIndex + 1} · {ev.grossAmount ?? ev.amountXlm}{" "}
                      {ev.assetSymbol ?? assetSymbol}
                      {ev.feeAmount && ev.feeAmount !== "0"
                        ? ` (fee ${ev.feeAmount})`
                        : ""}{" "}
                      · L{ev.ledger}
                    </span>
                    <a
                      href={`https://stellar.expert/explorer/testnet/tx/${ev.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-amber-300 hover:underline"
                    >
                      tx
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-stone-500">No audit entries yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-stone-800/80 bg-stone-950/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-stone-300">
                    {log.action}
                  </span>
                  {log.status === "approved" ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      approved
                    </span>
                  ) : (
                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                      blocked
                    </span>
                  )}
                </div>

                {log.errorName && (
                  <p className="mt-1 font-mono text-[11px] text-rose-300">
                    {log.errorCode !== null ? `#${log.errorCode} ` : ""}
                    {log.errorName}
                  </p>
                )}

                {log.txHash && (
                  <a
                    href={`https://stellar.expert/explorer/testnet/tx/${log.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-amber-300 hover:underline"
                  >
                    {shorten(log.txHash)}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
