/** Run: npm test. Checks the funding maths that the UI and the keeper rely on. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { toQuotes, perpPerp, spotPerp, accruedPnl, hedgeRisk, cpmmImpactPct, DEFAULT_ASSUMPTIONS, HOURS_PER_YEAR, type CgDerivativeTicker } from "../lib/funding";

const now = 1_800_000_000;
const t = (market: string, index_id: string, funding_rate: number, extra: Partial<CgDerivativeTicker> = {}): CgDerivativeTicker => ({
  market, symbol: `${index_id}USDT`, index_id, price: "100", contract_type: "perpetual", index: 100, basis: 0, spread: 0.01,
  funding_rate, open_interest: 50_000_000, volume_24h: 100_000_000, last_traded_at: now - 30, expired_at: null, ...extra,
});

test("rates are normalised to per hour using each venue's interval", () => {
  const q = toQuotes([t("Binance (Futures)", "SOL", 0.01), t("Hyperliquid (Futures)", "SOL", 0.00125)], now);
  const bin = q.find((x) => x.venue.key === "binance")!, hl = q.find((x) => x.venue.key === "hyperliquid")!;
  assert.equal(bin.hourlyPct, 0.01 / 8);
  assert.equal(hl.hourlyPct, 0.00125);
  assert.ok(Math.abs(bin.aprPct - 10.95) < 0.01, "0.01% per 8h is 10.95% APR");
});

test("drift, stale, dated and unknown markets are dropped", () => {
  const q = toQuotes([
    t("Drift Protocol", "SOL", 0.5),
    t("Binance (Futures)", "SOL", 0.01, { last_traded_at: now - 7200 }),
    t("Binance (Futures)", "SOL", 0.01, { contract_type: "futures", expired_at: now + 1000 }),
    t("Some Exchange", "SOL", 0.01),
    t("Bybit (Futures)", "DOGE", 0.01),
  ], now);
  assert.equal(q.length, 0);
});

test("perp-perp shorts the higher rate, longs the lower, and nets costs", () => {
  const q = toQuotes([t("Binance (Futures)", "SOL", 0.03), t("Hyperliquid (Futures)", "SOL", -0.001)], now);
  const [o] = perpPerp(q, { ...DEFAULT_ASSUMPTIONS, holdHours: 168 });
  assert.equal(o.short.venue.key, "binance");
  assert.equal(o.long!.venue.key, "hyperliquid");
  const gross = 0.03 / 8 + 0.001;
  assert.ok(Math.abs(o.grossHourlyPct - gross) < 1e-12);
  const cost = 2 * 0.05 + 2 * 0.045 + 0.02;
  assert.ok(Math.abs(o.costPct - cost) < 1e-12);
  assert.ok(Math.abs(o.netAprPct - ((gross * 168 - cost) / 168) * HOURS_PER_YEAR) < 1e-9);
  assert.ok(Math.abs(o.breakevenHours - cost / gross) < 1e-9);
  assert.equal(o.tradable, true);
});

test("a spread that cannot pay its costs inside the hold is blocked", () => {
  const q = toQuotes([t("Binance (Futures)", "SOL", 0.0101), t("Bybit (Futures)", "SOL", 0.01)], now);
  const [o] = perpPerp(q);
  assert.equal(o.tradable, false);
  assert.ok(o.flags.some((f) => f.level === "block"));
});

test("thin open interest blocks a leg", () => {
  const q = toQuotes([t("Binance (Futures)", "WIF", 0.05), t("Hyperliquid (Futures)", "WIF", 0, { open_interest: 1_000_000 })], now);
  assert.equal(perpPerp(q).length, 0, "only one leg passes the OI floor");
});

test("spot-perp uses the Solana pool's fee and price impact", () => {
  const q = toQuotes([t("Binance (Futures)", "SOL", 0.02)], now);
  const [o] = spotPerp(q, { SOL: { asset: "SOL", poolName: "SOL / USDC", dex: "Orca", poolAddress: "x", reserveUsd: 20_000_000, totalReserveUsd: 60_000_000, feePct: 0.04, feeKnown: true, volume24h: 1e8 } });
  const impact = 2 * cpmmImpactPct(25_000, 60_000_000);
  assert.ok(Math.abs(o.costPct - (0.1 + 0.08 + impact + 0.01)) < 1e-12);
  assert.ok(impact > 0.15 && impact < 0.2, "$25K into $60M of liquidity is about 0.17% round trip");
  assert.equal(o.tradable, true);
});

test("accrued PnL spreads costs across the hold", () => {
  const q = toQuotes([t("Binance (Futures)", "SOL", 0.03), t("Hyperliquid (Futures)", "SOL", 0)], now);
  const [o] = perpPerp(q);
  const pnl = accruedPnl(o, 10_000, 24);
  const expect = ((o.grossHourlyPct - o.costPct / DEFAULT_ASSUMPTIONS.holdHours) / 100) * 10_000 * 24;
  assert.ok(Math.abs(pnl - expect) < 1e-9);
});

test("hedge risk: flat prices give zero vol, volatile prices cap leverage", () => {
  assert.equal(hedgeRisk(Array(48).fill(100))!.annualVolPct, 0);
  const wild = Array.from({ length: 200 }, (_, i) => 100 * (1 + 0.03 * Math.sin(i)));
  const r = hedgeRisk(wild)!;
  assert.ok(r.maxLeverage >= 1 && r.maxLeverage < 10);
});

test("venue symbol formats are all read, coin-quoted pairs are not", () => {
  const q = toQuotes([
    t("OKX (Futures)", "BTC", 0.01, { symbol: "BTC-USDT-SWAP" }),
    t("Hyperliquid (Futures)", "SOL", 0.001, { symbol: "SOL" }),
    t("Bitget Futures", "ETH", 0.01, { symbol: "ETHUSDT_UMCBL" }),
    t("Binance (Futures)", "BONK", 0.01, { symbol: "1000BONKUSDT", price: "0.02" }),
    t("Bybit (Futures)", "ETH", 0.01, { symbol: "ETHBTC" }),
  ], now);
  assert.deepEqual(q.map((x) => `${x.venue.key}:${x.asset}`).sort(), ["binance:BONK", "bitget:ETH", "hyperliquid:SOL", "okx:BTC"]);
  assert.ok(Math.abs(q.find((x) => x.asset === "BONK")!.price - 0.00002) < 1e-12, "1000x contracts are scaled back to one token");
});
