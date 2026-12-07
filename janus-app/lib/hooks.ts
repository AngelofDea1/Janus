"use client";
import { useEffect, useState } from "react";
import { getVaultStats, VaultStats } from "./janus-program";

export interface Exec { id: string; asset: string; route: string; spread: string; volume: number; yieldAmount: number; timestamp: number; status?: string }
export interface Rate { asset: string; short: string; shortRate: number; long: string; longRate: number; spread: number; apy: number }

function usePoll<T>(load: () => Promise<T>, ms: number, initial: T | null = null) {
  const [data, setData] = useState<T | null>(initial);
  useEffect(() => {
    let live = true;
    const run = () => load().then((d) => live && setData(d)).catch(() => {});
    run();
    const i = setInterval(run, ms);
    return () => { live = false; clearInterval(i); };
  }, []); // eslint-disable-line
  return data;
}

export const useStats = () => usePoll<VaultStats>(getVaultStats, 20000);
export const useExecutions = () =>
  usePoll<{ demo: boolean; executions: Exec[] }>(() => fetch("/api/executions").then((r) => r.json()).then((j) => ({ demo: !!j.demo, executions: j.executions || [] })), 20000);
export const useRates = () =>
  usePoll<{ demo: boolean; rates: Rate[] }>(() => fetch("/api/funding-rates").then((r) => r.json()), 30000);
