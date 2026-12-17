"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { WalletButton } from "./wallet/WalletButton";

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-stone-800/80 bg-[#0c0a09]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-amber-700/10 text-amber-300 shadow-inner transition group-hover:border-amber-400/50">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="flex flex-col">
            <span className="font-serif text-lg font-semibold tracking-tight text-stone-100">
              Smart Gift Vaults
            </span>
            <span className="text-[10px] uppercase tracking-[0.18em] text-amber-400/80">
              Stellar Soroban · Protocol 30
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-3 sm:gap-5">
          <Link
            href="/"
            className="hidden text-sm text-stone-300 transition hover:text-amber-200 sm:inline-block"
          >
            Home
          </Link>
          <Link
            href="/create"
            className="hidden text-sm text-stone-300 transition hover:text-amber-200 sm:inline-block"
          >
            Create Vault
          </Link>
          <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 md:inline-block">
            Testnet Live
          </span>
          <WalletButton />
        </nav>
      </div>
    </header>
  );
}
