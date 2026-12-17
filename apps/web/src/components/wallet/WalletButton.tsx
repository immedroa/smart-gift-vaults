"use client";

import { LogOut, Wallet } from "lucide-react";
import { useWallet } from "./WalletProvider";

function shortenAddress(addr: string) {
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnecting, error, connect, disconnect } = useWallet();

  if (address) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1.5 text-xs font-medium text-amber-200">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span className="font-mono">{shortenAddress(address)}</span>
        <button
          type="button"
          onClick={() => void disconnect()}
          title="Disconnect wallet"
          className="ml-1 rounded-full p-1 text-amber-200/70 transition hover:bg-amber-500/20 hover:text-amber-100"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => void connect()}
        disabled={isConnecting}
        className="inline-flex items-center gap-2 rounded-full border border-stone-700 bg-stone-900/90 px-4 py-1.5 text-xs font-medium text-stone-100 transition hover:border-amber-500/60 hover:bg-stone-800 disabled:opacity-50"
      >
        <Wallet className="h-3.5 w-3.5 text-amber-400" />
        {isConnecting ? "Connecting..." : "Connect Wallet"}
      </button>
      {error && (
        <span
          title={error}
          className="hidden max-w-[160px] truncate rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] text-rose-300 sm:inline-block"
        >
          {error}
        </span>
      )}
    </div>
  );
}
