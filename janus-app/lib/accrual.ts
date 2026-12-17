/**
 * When the vault's current capital started earning.
 *
 * The keeper accrues from the last harvest. If the vault was emptied after that harvest and funded again,
 * the new deposit must not be credited with hours it was not in the vault: accrual starts at the latest
 * deposit that landed in an empty vault after the last harvest. Pure, so the keeper and the tests share it.
 */
export interface DepositEvent { ts: number; vault: string; assets: number; totalAssets: number }

export function accrualStart(lastHarvest: number, vault: string, deposits: DepositEvent[]): number {
  const refills = deposits.filter((d) => d.vault === vault && d.ts > lastHarvest && d.totalAssets - d.assets <= 1e-6);
  return refills.length ? Math.max(lastHarvest, ...refills.map((d) => d.ts)) : lastHarvest;
}

/** Mirrors the program's harvest cap: at most 50% APR on vault assets for the time since the last harvest, capped at 7 days. */
export const ONCHAIN_HARVEST = { maxAprPct: 50, maxWindowHours: 7 * 24 };

export function onchainHarvestCap(totalAssets: number, lastHarvestMs: number, nowMs = Date.now()): number {
  const hours = Math.min(Math.max(0, (nowMs - lastHarvestMs) / 3600e3), ONCHAIN_HARVEST.maxWindowHours);
  return (totalAssets * ONCHAIN_HARVEST.maxAprPct) / 100 * hours / 8760;
}
