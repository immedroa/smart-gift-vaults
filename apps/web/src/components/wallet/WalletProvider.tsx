"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

interface WalletContextValue {
  address: string | null;
  isConnecting: boolean;
  error: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  signTransaction: (xdr: string) => Promise<string>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedRef = useRef(false);

  const ensureKit = useCallback(async () => {
    const [{ StellarWalletsKit, Networks }, { defaultModules }] =
      await Promise.all([
        import("@creit.tech/stellar-wallets-kit"),
        import("@creit.tech/stellar-wallets-kit/modules/utils"),
      ]);

    if (!initializedRef.current) {
      StellarWalletsKit.init({
        network: Networks.TESTNET,
        modules: defaultModules(),
      });
      initializedRef.current = true;
    }

    return { StellarWalletsKit, Networks };
  }, []);

  useEffect(() => {
    // Restore previous wallet session if already connected in browser storage
    let mounted = true;
    (async () => {
      try {
        const { StellarWalletsKit } = await ensureKit();
        const res = await StellarWalletsKit.getAddress();
        if (mounted && res?.address) {
          setAddress(res.address);
        }
      } catch {
        // No active wallet session yet
      }
    })();
    return () => {
      mounted = false;
    };
  }, [ensureKit]);

  const connect = useCallback(async (): Promise<string | null> => {
    setIsConnecting(true);
    setError(null);
    try {
      const { StellarWalletsKit } = await ensureKit();
      const { address: connectedAddress } = await StellarWalletsKit.authModal();
      setAddress(connectedAddress);
      return connectedAddress;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to connect wallet";
      setError(msg);
      return null;
    } finally {
      setIsConnecting(false);
    }
  }, [ensureKit]);

  const disconnect = useCallback(async () => {
    try {
      const { StellarWalletsKit } = await ensureKit();
      await StellarWalletsKit.disconnect();
    } catch {
      // Ignore disconnect errors
    } finally {
      setAddress(null);
      setError(null);
    }
  }, [ensureKit]);

  const signTransaction = useCallback(
    async (xdr: string): Promise<string> => {
      const { StellarWalletsKit } = await ensureKit();
      const activeAddress = address ?? (await connect());
      if (!activeAddress) {
        throw new Error("Connect your Stellar wallet to sign the transaction.");
      }
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
        networkPassphrase: TESTNET_PASSPHRASE,
        address: activeAddress,
      });
      return signedTxXdr;
    },
    [address, connect, ensureKit]
  );

  return (
    <WalletContext.Provider
      value={{
        address,
        isConnecting,
        error,
        connect,
        disconnect,
        signTransaction,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used inside <WalletProvider>");
  }
  return ctx;
}
