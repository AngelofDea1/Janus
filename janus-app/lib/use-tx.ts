"use client";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { explorerTx } from "./solana";
import { readableError } from "./janus-chain";

/** Runs one program call with a pending toast, a Solscan link on success and a decoded error on failure. */
export function useTx(onDone?: () => void | Promise<void>) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (label: string, send: () => Promise<string>) => {
    setBusy(true);
    const id = toast.loading(`${label}: confirm in your wallet`);
    try {
      const sig = await send();
      toast.success(`${label} confirmed`, { id, action: { label: "Solscan", onClick: () => window.open(explorerTx(sig), "_blank", "noreferrer") } });
      await onDone?.();
      return true;
    } catch (e) {
      console.error(`[janus] ${label} failed`, e);
      toast.error(readableError(e), { id });
      return false;
    } finally {
      setBusy(false);
    }
  }, [onDone]);
  return { busy, run };
}
