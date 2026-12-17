/** Run: npm test. Checks the funding maths that the UI and the keeper rely on. */
import { test } from "node:test";
import { accrualStart, onchainHarvestCap } from "../lib/accrual";
import assert from "node:assert/strict";
import { toQuotes, perpPerp, spotPerp, rankOpportunities, accruedPnl, hedgeRisk, cpmmImpactPct, projectPosition, DEFAULT_ASSUMPTIONS, HOURS_PER_YEAR, type CgDerivativeTicker, type SpotLeg } from "../lib/funding";

const now = 1_800_000_000;
const t = (market: string, index_id: string, funding_rate: number, extra: Partial<CgDerivativeTicker> = {}): CgDerivativeTicker => ({
  market, symbol: `${index_id}/USDC`, index_id, coin_id: index_id.toLowerCase(), price: "100", contract_type: "perpetual", index: 100, basis: 0, spread: 0.01,
  funding_rate, open_interest: 5_000_000, volume_24h: 20_000_000, last_traded_at: now - 30, expired_at: null, ...extra,
});
const leg = (asset: string, extra: Partial<SpotLeg> = {}): SpotLeg => ({ asset, poolName: `${asset} / USDC`, dex: "Orca", poolAddress: "x", reserveUsd: 20_000_000, totalReserveUsd: 60_000_000, feePct: 0.04, feeKnown: true, volume24h: 1e8, ...extra });

test("only Solana perp DEXes are read; CEXs, Drift and Jupiter are ignored", () => {
  const q = toQuotes([
    t("Pacifica", "SOL", 0.001), t("Phoenix", "SOL", 0.008),
    t("Binance (Futures)", "SOL", 0.01), t("Hyperliquid (Futures)", "SOL", 0.001), t("Drift Protocol", "SOL", 0.5), t("Jupiter Perps", "SOL", 0.1),
  ], now);
  assert.deepEqual(q.map((x) => x.venue.key).sort(), ["pacifica", "phoenix"]);
});

test("rates are normalised to per hour with each venue's interval", () => {
  const q = toQuotes([t("Pacifica", "SOL", 0.00125), t("Phoenix", "SOL", 0.002)], now);
  const pac = q.find((x) => x.venue.key === "pacifica")!, phx = q.find((x) => x.venue.key === "phoenix")!;
  assert.equal(pac.hourlyPct, 0.00125);
  assert.equal(phx.hourlyPct, 0.002, "Phoenix settles hourly too");
  assert.ok(Math.abs(pac.aprPct - 10.95) < 0.01, "0.00125% an hour is 10.95% APR");
});

test("any token listed on a Solana perp DEX is picked up, stale and dated markets are not", () => {
  const q = toQuotes([
    t("Pacifica", "HYPE", 0.001), t("Pacifica", "ZEC", 0.001),
    t("Pacifica", "WIF", 0.001, { last_traded_at: now - 5 * 3600 }),
    t("Pacifica", "BTC", 0.001, { contract_type: "futures", expired_at: now + 1000 }),
  ], now);
  assert.deepEqual(q.map((x) => x.asset).sort(), ["HYPE", "ZEC"]);
});

test("spot-perp shorts the best Solana perp and prices the Solana pool leg", () => {
  const q = toQuotes([t("Pacifica", "SOL", 0.004), t("Phoenix", "SOL", 0.003)], now);
  const [o] = spotPerp(q, { SOL: leg("SOL") });
  assert.equal(o.short.venue.key, "pacifica", "0.004%/h beats 0.003%/h");
  const impact = 2 * cpmmImpactPct(DEFAULT_ASSUMPTIONS.notional, 60_000_000);
  assert.ok(Math.abs(o.costPct - (2 * 0.04 + 2 * 0.04 + impact + 0.01)) < 1e-12);
  assert.ok(Math.abs(o.netAprPct - ((0.004 * 336 - o.costPct) / 336) * HOURS_PER_YEAR) < 1e-9);
  assert.equal(o.tradable, true);
  assert.equal(o.verified, true);
});

test("pairs on unverified venues are shown but flagged and not verified", () => {
  const q = toQuotes([t("GMX Perpetuals V2 (Solana)", "SOL", 0.05, { symbol: "SOL/USD[WSOL-USDC]" })], now);
  const [o] = spotPerp(q, { SOL: leg("SOL") });
  assert.equal(o.short.venue.key, "gmtrade");
  assert.equal(o.verified, false);
  assert.ok(o.flags.some((f) => /watch only/.test(f.text)));
});

test("a spread that cannot pay its costs inside the hold is blocked", () => {
  const q = toQuotes([t("Pacifica", "SOL", 0.0001)], now);
  const [o] = spotPerp(q, { SOL: leg("SOL") });
  assert.equal(o.tradable, false);
  assert.ok(o.flags.some((f) => f.level === "block"));
});

test("negative funding never shows as a carry", () => {
  const q = toQuotes([t("Pacifica", "ETH", -0.002)], now);
  const [o] = spotPerp(q, { ETH: leg("ETH") });
  assert.equal(o.tradable, false);
  assert.ok(o.netAprPct < 0);
});

test("perp-perp between two Solana venues", () => {
  const q = toQuotes([t("Pacifica", "BTC", 0.003), t("Phoenix", "BTC", -0.001)], now);
  const [o] = perpPerp(q);
  assert.equal(o.short.venue.key, "pacifica");
  assert.equal(o.long!.venue.key, "phoenix");
  assert.ok(Math.abs(o.grossHourlyPct - 0.004) < 1e-12);
  assert.equal(o.verified, true);
});

test("symbol formats and 1000x contracts", () => {
  const q = toQuotes([
    t("Pacifica", "BONK", 0.001, { symbol: "kBONK/USDC", index_id: "BONK", price: "0.02" }),
    t("Phoenix", "BONK", 0.001, { symbol: "1000BONK-PERP", price: "0.02" }),
    t("Phoenix", "ETH", 0.001, { symbol: "ETH/BTC" }),
  ], now);
  assert.deepEqual(q.map((x) => `${x.venue.key}:${x.asset}`).sort(), ["pacifica:BONK", "phoenix:BONK"]);
  assert.ok(Math.abs(q.find((x) => x.venue.key === "phoenix")!.price - 0.00002) < 1e-12);
});

test("accrued PnL and the position calculator agree", () => {
  const short = { openInterest: 5_000_000, bidAskPct: 0.02, venue: { takerPct: 0.04 } };
  const o = { type: "perp-perp" as const, short, long: short, spot: null, grossHourlyPct: 0.003, costPct: 0.2 };
  const pnl = accruedPnl(o, 10_000, 24);
  assert.ok(Math.abs(pnl - ((0.003 - 0.2 / DEFAULT_ASSUMPTIONS.holdHours) / 100) * 10_000 * 24) < 1e-9);
  const p = projectPosition(o, 10_000, 336);
  assert.ok(Math.abs(p.funding - 100.8) < 1e-9);
  assert.ok(Math.abs(p.costs - 20) < 1e-9);
  assert.ok(Math.abs(p.net - 80.8) < 1e-9);
  assert.ok(Math.abs(p.breakevenHours - 0.2 / 0.003) < 1e-9);
  assert.ok(Math.abs(p.netAprPct - (80.8 / 10_000) * (HOURS_PER_YEAR / 336) * 100) < 1e-9);
  assert.ok(Math.abs(p.oiShare - 10_000 / 5_000_000) < 1e-12);
});

test("calculator reprices spot impact for the chosen size", () => {
  const short = { openInterest: 5_000_000, bidAskPct: 0.05, venue: { takerPct: 0.04 } };
  const spot = { reserveUsd: 1_000_000, totalReserveUsd: 1_000_000, feePct: 0.25 } as SpotLeg;
  const o = { type: "spot-perp" as const, short, long: null, spot, grossHourlyPct: 0.002, costPct: 0 };
  const small = projectPosition(o, 1_000, 24), big = projectPosition(o, 250_000, 24);
  const base = 2 * 0.04 + 2 * 0.25 + 0.05;
  assert.ok(Math.abs(small.costPct - (base + 2 * cpmmImpactPct(1_000, 1_000_000))) < 1e-12);
  assert.ok(Math.abs(big.costPct - (base + 2 * cpmmImpactPct(250_000, 1_000_000))) < 1e-12);
  assert.ok(big.costPct > small.costPct && big.breakevenHours > small.breakevenHours);
  assert.ok(Math.abs(big.costs - (big.costPct / 100) * 250_000) < 1e-9);
});

test("hedge risk: flat prices give zero vol, volatile prices cap leverage", () => {
  assert.equal(hedgeRisk(Array(48).fill(100))!.annualVolPct, 0);
  const wild = Array.from({ length: 200 }, (_, i) => 100 * (1 + 0.03 * Math.sin(i)));
  const r = hedgeRisk(wild)!;
  assert.ok(r.maxLeverage >= 1 && r.maxLeverage < 10);
});

test("real names starting with K are kept, kBONK is scaled", () => {
  const q = toQuotes([t("Pacifica", "KAITO", 0.001, { symbol: "KAITO-PERP_USDC" }), t("Pacifica", "kBONK", 0.001, { symbol: "kBONK-PERP_USDC", price: "0.02" })], now);
  assert.deepEqual(q.map((x) => x.asset).sort(), ["BONK", "KAITO"]);
  assert.ok(Math.abs(q.find((x) => x.asset === "BONK")!.price - 0.00002) < 1e-12);
});

test("a missing bid-ask is never priced as free", () => {
  const [q] = toQuotes([t("Phoenix", "SOL", 0.002, { spread: 0 })], now);
  assert.equal(q.bidAskAssumed, true);
  assert.ok(q.bidAskPct > 0);
});

test("pairs the keeper can trade rank first", () => {
  const q = toQuotes([t("Pacifica", "SOL", 0.01), t("GMX Perpetuals V2 (Solana)", "ETH", 0.05, { symbol: "ETH/USD[WETH-USDC]" })], now);
  const ranked = rankOpportunities(spotPerp(q, { SOL: leg("SOL"), ETH: leg("ETH") }));
  assert.equal(ranked[0].asset, "SOL", "verified SOL above the higher but watch-only ETH");
});

test("a watch-only venue paying more does not hide the verified route", () => {
  const q = toQuotes([
    t("GMX Perpetuals V2 (Solana)", "NVDA", 0.01, { symbol: "NVDA/USD[USDC-USDC]" }),
    t("Phoenix", "NVDA", 0.004), t("Pacifica", "NVDA", 0.001),
  ], now);
  const pp = perpPerp(q);
  assert.equal(pp.length, 2, "best route overall plus the best verified route");
  const ver = pp.find((o) => o.verified)!;
  assert.deepEqual([ver.short.venue.key, ver.long!.venue.key], ["phoenix", "pacifica"]);
  const sp = spotPerp(q, { NVDA: leg("NVDA") });
  assert.deepEqual(sp.map((o) => o.short.venue.key), ["gmtrade", "phoenix"]);
  assert.equal(rankOpportunities([...sp, ...pp]).find((o) => o.tradable)!.verified, true, "the keeper's route ranks first");
});

test("no duplicate route when the best pair is already on verified venues", () => {
  const q = toQuotes([t("Phoenix", "SOL", 0.004), t("Pacifica", "SOL", 0.001)], now);
  assert.equal(perpPerp(q).length, 1);
  assert.equal(spotPerp(q, { SOL: leg("SOL") }).length, 1);
});

test("a deposit into an emptied vault is not paid for time before it arrived", () => {
  const h = 1_000_000, dep = h + 3_600_000 * 40;
  assert.equal(accrualStart(h, "V", [{ ts: dep, vault: "V", assets: 10_000, totalAssets: 10_000 }]), dep, "vault was empty: start at the deposit");
  assert.equal(accrualStart(h, "V", [{ ts: dep, vault: "V", assets: 100, totalAssets: 10_100 }]), h, "vault already held capital: keep the last harvest");
  assert.equal(accrualStart(h, "V", [{ ts: dep, vault: "W", assets: 10_000, totalAssets: 10_000 }]), h, "other vaults do not count");
  assert.equal(accrualStart(h, "V", [{ ts: h - 1, vault: "V", assets: 10_000, totalAssets: 10_000 }]), h, "deposits before the last harvest do not count");
});

test("the keeper's harvest cap matches the program's", () => {
  const h = 1_000_000_000;
  // 1000 USDC, first harvest: the window is capped at 7 days, so 1000 * 50% * 168 / 8760 = 9.589
  assert.ok(Math.abs(onchainHarvestCap(1000, 0, h) - 9.589) < 0.001);
  // 30 minutes after the last harvest on 81,595 USDC: about 2.33
  assert.ok(Math.abs(onchainHarvestCap(81_595, h - 1_800_000, h) - 2.3286) < 0.001);
  assert.equal(onchainHarvestCap(1000, h + 5, h), 0, "a clock behind the last harvest allows nothing");
});
