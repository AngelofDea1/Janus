// Sample rows shown until the Solana keeper is writing real executions.
// Flagged `demo: true` by the API so the UI can label it honestly.
const now = () => Date.now();
export const sampleExecutions = () => [
  { id: "sample-1", asset: "SOL", route: "Short perp / Long spot", spread: "0.0571", volume: 14123.14, yieldAmount: 8.06, status: "Executed", timestamp: now() - 12 * 60e3 },
  { id: "sample-2", asset: "BTC", route: "Short perp / Long spot", spread: "0.0312", volume: 24500, yieldAmount: 7.64, status: "Executed", timestamp: now() - 41 * 60e3 },
  { id: "sample-3", asset: "ETH", route: "Short perp / Long spot", spread: "0.0467", volume: 18200, yieldAmount: 8.5, status: "Executed", timestamp: now() - 96 * 60e3 },
  { id: "sample-4", asset: "JUP", route: "Short perp / Long spot", spread: "0.0634", volume: 9800, yieldAmount: 6.21, status: "Executed", timestamp: now() - 3.4 * 3600e3 },
  { id: "sample-5", asset: "SOL", route: "Short perp / Long spot", spread: "0.0289", volume: 21000, yieldAmount: 6.07, status: "Executed", timestamp: now() - 5.1 * 3600e3 },
  { id: "sample-6", asset: "BONK", route: "Short perp / Long spot", spread: "0.0812", volume: 6400, yieldAmount: 5.2, status: "Executed", timestamp: now() - 7.8 * 3600e3 },
];

/* ---------- Preview data (clearly labelled in the UI until the program is live) ---------- */
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

export function sampleSeries(days = 30, base = 30, vol = 4, seed = 7) {
  const r = seeded(seed);
  const out: { t: number; v: number }[] = [];
  let v = base;
  for (let i = days - 1; i >= 0; i--) {
    v += (r() - 0.48) * vol;
    out.push({ t: Date.now() - i * 86400e3, v: Math.max(1, v) });
  }
  return out;
}
// Rescale so the last point equals the headline stat.
const endAt = (s: { t: number; v: number }[], end: number) => { const k = end / s[s.length - 1].v; return s.map((p) => ({ ...p, v: p.v * k })); };
export const sampleApy = (end = 32.4) => endAt(sampleSeries(30, 30, 3.2, 11), end);
export const sampleTvl = (end = 128450) => endAt(sampleSeries(30, 90000, 6500, 5).map((p, i) => ({ ...p, v: p.v + i * 1300 })), end);

export const sampleRates = [
  { asset: "SOL", short: "Perp", shortRate: 0.0124, long: "Spot", longRate: 0 },
  { asset: "BTC", short: "Perp", shortRate: 0.0092, long: "Spot", longRate: 0 },
  { asset: "ETH", short: "Perp", shortRate: 0.0108, long: "Spot", longRate: 0 },
  { asset: "JUP", short: "Perp", shortRate: 0.0187, long: "Spot", longRate: 0 },
  { asset: "BONK", short: "Perp", shortRate: 0.0231, long: "Spot", longRate: 0 },
  { asset: "WIF", short: "Perp", shortRate: 0.0166, long: "Spot", longRate: 0 },
  { asset: "JTO", short: "Perp", shortRate: 0.0143, long: "Spot", longRate: 0 },
  { asset: "PYTH", short: "Perp", shortRate: 0.0119, long: "Spot", longRate: 0 },
].map((r) => {
  const spread = r.shortRate - r.longRate; // % per 8h
  return { ...r, spread, apy: spread * 3 * 365 };
});

export const sampleProposals = [
  { id: 3, type: "Update max TVL cap", detail: "10M → 15M USDC", status: "queued" as const, approvals: 5, needed: 5, eta: Date.now() + 14 * 3600e3 },
  { id: 2, type: "Rotate keeper", detail: "Keeper key rotation", status: "executed" as const, approvals: 5, needed: 5, eta: Date.now() - 3 * 86400e3 },
  { id: 1, type: "Add venue", detail: "New perp market route", status: "pending" as const, approvals: 3, needed: 5, eta: Date.now() + 2 * 86400e3 },
];

export const sampleAudit = [
  { id: "a1", event: "ExecutionReported", actor: "Keeper", amount: 14123.14, ts: Date.now() - 12 * 60e3 },
  { id: "a2", event: "InsuranceFunded", actor: "Program", amount: 0.4, ts: Date.now() - 12 * 60e3 },
  { id: "a3", event: "WithdrawClaimed", actor: "Depositor", amount: 2500, ts: Date.now() - 2.2 * 3600e3 },
  { id: "a4", event: "ExecutionReported", actor: "Keeper", amount: 24500, ts: Date.now() - 5 * 3600e3 },
  { id: "a5", event: "ParamsUpdated", actor: "Multisig", amount: 0, ts: Date.now() - 1.4 * 86400e3 },
  { id: "a6", event: "KeeperRotated", actor: "Multisig", amount: 0, ts: Date.now() - 3 * 86400e3 },
];
