import {
  Bot,
  Briefcase,
  Clock,
  Coins,
  ExternalLink,
  Gift,
  Layers,
  ShieldCheck,
  Store,
  Zap,
} from "lucide-react";
import { LandingHeroActions } from "@/components/LandingHeroActions";
import { getExplorerContractUrl, getStellarConfig } from "@/lib/stellar";

const GUARANTEES = [
  {
    icon: Zap,
    title: "Immutable Daily Limit",
    code: "ExceedsDailyLimit (#8)",
    description:
      "Every day slot enforces a strict cap in stroops. If the AI agent tries to overspend, Soroban reverts before moving a single stroop.",
  },
  {
    icon: Clock,
    title: "24-Hour Time Lock",
    code: "DayLocked (#5)",
    description:
      "The contract checks env.ledger().timestamp() against start_timestamp. Future calendar days cannot be unlocked early.",
  },
  {
    icon: Store,
    title: "Merchant Whitelist",
    code: "MerchantNotWhitelisted (#10)",
    description:
      "Only merchant addresses approved by the vault owner can receive XLM SAC settlements via HTTP 402.",
  },
  {
    icon: ShieldCheck,
    title: "On-Chain Anti-Replay",
    code: "RequestAlreadyUsed (#11)",
    description:
      "Each 32-byte request_id is burned in persistent storage on settlement and in the merchant store after getTransaction verification.",
  },
];

export default function HomePage() {
  let contractId = "";
  let explorerContractUrl = "https://stellar.expert/explorer/testnet";
  try {
    const cfg = getStellarConfig();
    contractId = cfg.contractId;
    explorerContractUrl = getExplorerContractUrl(cfg.contractId);
  } catch {
    contractId = "Configure GIFT_VAULT_CONTRACT_ID";
  }

  return (
    <div className="relative overflow-hidden">
      {/* Warm ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-amber-500/10 blur-[130px]"
      />

      <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-xs font-medium text-amber-200">
          <Gift className="h-3.5 w-3.5 text-amber-400" />
          Couples&apos; Advent Calendar · Birthdays · Delegated AI Budgets
        </div>

        <h1 className="mt-6 max-w-4xl font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-stone-50 sm:text-6xl">
          Programmable gift vaults &amp; AI budgets with{" "}
          <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-300 bg-clip-text text-transparent">
            unbreakable rules on Soroban
          </span>
          .
        </h1>

        <p className="mt-6 max-w-2xl text-base leading-relaxed text-stone-300 sm:text-lg">
          Deposit XLM into a smart vault, set a daily spending cap, and
          whitelist trusted merchants. Our AI curator negotiates real
          surprises over <span className="font-mono text-amber-200">HTTP 402</span>{" "}
          while Stellar Protocol 30 enforces every policy on-chain.
        </p>

        <div className="mt-9">
          <LandingHeroActions />
        </div>

        {/* Contract badge */}
        <div className="mt-8 inline-flex flex-wrap items-center gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 px-4 py-2.5 text-xs text-stone-300">
          <span className="text-stone-400">Soroban Testnet Contract:</span>
          <code className="font-mono text-amber-200">{contractId}</code>
          <a
            href={explorerContractUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-amber-300 underline decoration-amber-500/40 underline-offset-4 hover:text-amber-200"
          >
            View on Stellar.expert
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </section>

      {/* 4 Guarantees Strip */}
      <section className="border-t border-stone-800/80 bg-stone-950/50 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400/90">
                Zero-Trust Architecture for AI Agents
              </p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-stone-100 sm:text-3xl">
                4 Verifiable On-Chain Guarantees
              </h2>
            </div>
            <p className="text-xs text-stone-400">
              Test every guardrail live from the On-Chain Inspector inside any
              vault.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GUARANTEES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.code}
                  className="rounded-2xl border border-stone-800/90 bg-[#14110f] p-5 transition hover:border-amber-500/35"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-mono text-[11px] text-amber-300/80">
                      {item.code}
                    </span>
                  </div>
                  <h3 className="mt-4 font-serif text-lg font-semibold text-stone-100">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-stone-400">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Beyond Advent: Same Contract, Three Markets */}
      <section className="border-t border-stone-800/80 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400/90">
                Same Soroban Contract, Three Markets
              </p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-stone-100 sm:text-3xl">
                Beyond Advent: Bounded AI Commerce on Stellar
              </h2>
            </div>
            <p className="text-xs text-stone-400">
              Live on Testnet today · Mainnet USDC via SAC ready
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-stone-800/90 bg-[#14110f] p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                  <Gift className="h-4 w-4" />
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  Live on Testnet · B2C
                </span>
              </div>
              <h3 className="mt-4 font-serif text-lg font-semibold text-stone-100">
                Programmable Gifting
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-stone-400">
                Advent calendars, birthdays, and travel allowances with 24h
                time-locks, daily caps, and AI-curated experiences.
              </p>
            </div>

            <div className="rounded-2xl border border-stone-800/90 bg-[#14110f] p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                  <Briefcase className="h-4 w-4" />
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  Live on Testnet · B2B
                </span>
              </div>
              <h3 className="mt-4 font-serif text-lg font-semibold text-stone-100">
                Corporate Team Stipends
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-stone-400">
                Policy-enforced daily remote perks—coffee, meals, and AI
                compute—with instant owner pause and clawback.
              </p>
            </div>

            <div className="rounded-2xl border border-stone-800/90 bg-[#14110f] p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                  <Bot className="h-4 w-4" />
                </span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-medium text-amber-200">
                  Live Testnet · Mainnet USDC Path
                </span>
              </div>
              <h3 className="mt-4 font-serif text-lg font-semibold text-stone-100">
                AI Agent HTTP 402 Budgets
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-stone-400">
                Autonomous compute and DePIN micro-purchases settled over HTTP
                402 without risking unrestricted wallet keys.
              </p>
            </div>
          </div>

          {/* Compact 3-column economics & Stellar advantages strip */}
          <div className="mt-6 grid gap-4 rounded-2xl border border-stone-800/80 bg-stone-950/60 p-5 md:grid-cols-3">
            <div className="flex gap-3">
              <Coins className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="text-xs font-semibold text-stone-100">
                  Live On-Chain Revenue Model
                </p>
                <p className="mt-1 text-xs leading-relaxed text-stone-400">
                  1.00% Merchant Discount Rate (<code className="font-mono text-amber-200">fee_bps = 100</code>, hardcoded{" "}
                  <code className="font-mono text-amber-200">500 bps</code> ceiling) split atomically inside{" "}
                  <code className="font-mono">unlock_day_and_pay</code> to protocol treasury—verifiable on Stellar.expert.
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="text-xs font-semibold text-stone-100">
                  Why Stellar
                </p>
                <p className="mt-1 text-xs leading-relaxed text-stone-400">
                  ~5s finality, sub-cent fees enabling $1–$10 HTTP 402
                  micro-payments, and native <strong>USDC via SAC</strong>.
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="text-xs font-semibold text-stone-100">
                  Multi-Asset SAC Ready
                </p>
                <p className="mt-1 text-xs leading-relaxed text-stone-400">
                  Supports both <strong>XLM SAC</strong> and{" "}
                  <strong>Circle USDC Testnet SAC</strong> today—selectable at
                  vault creation.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
