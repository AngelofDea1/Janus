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
