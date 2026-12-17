import { Suspense } from "react";
import { VaultDashboard } from "@/components/vault/VaultDashboard";

async function VaultPageContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const vaultId = Number(id);

  if (!Number.isInteger(vaultId) || vaultId <= 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center text-sm text-rose-300">
        Invalid vault ID: {id}
      </div>
    );
  }

  return <VaultDashboard vaultId={vaultId} />;
}

export default function VaultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-24 text-center text-sm text-stone-400">
          Loading vault…
        </div>
      }
    >
      <VaultPageContent params={params} />
    </Suspense>
  );
}
