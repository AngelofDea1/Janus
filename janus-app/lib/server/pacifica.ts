/**
 * Pacifica REST client for the keeper's perp leg.
 *
 * Every write is signed with an API agent key: an Ed25519 key bound to the Pacifica account that can place
 * and cancel orders. The account's own wallet key never reaches the server. Signing follows Pacifica's
 * published procedure: {timestamp, expiry_window, type, data} with keys sorted at every level, compact JSON,
 * UTF-8 bytes, Ed25519, base58. https://docs.pacifica.fi/api-documentation/api/signing/implementation
 *
 * PACIFICA_NETWORK=testnet (default) talks to test-api.pacifica.fi, which uses real signing and test funds.
 */
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { ed25519 } from "@noble/curves/ed25519.js";
import { randomUUID } from "node:crypto";

export const PACIFICA_NETWORK = (process.env.PACIFICA_NETWORK || "testnet") === "mainnet" ? "mainnet" : "testnet";
export const PACIFICA_API = PACIFICA_NETWORK === "mainnet" ? "https://api.pacifica.fi/api/v1" : "https://test-api.pacifica.fi/api/v1";
export const PACIFICA_APP = PACIFICA_NETWORK === "mainnet" ? "https://app.pacifica.fi" : "https://test-app.pacifica.fi";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** Recursively sort object keys, as Pacifica requires before serialising. */
export function sortKeys(v: Json): Json {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, Json>)[k])]));
  return v;
}

/** The exact string Pacifica verifies: compact JSON of the sorted {data, expiry_window, timestamp, type}. */
export function signingMessage(type: string, data: Record<string, Json>, timestamp: number, expiryWindow: number) {
  return JSON.stringify(sortKeys({ timestamp, expiry_window: expiryWindow, type, data }));
}

export interface PacificaCreds { account: string; agent: Keypair }

/** PACIFICA_ACCOUNT is the main wallet address; PACIFICA_AGENT_KEY the agent's secret key (base58 or JSON array). */
export function loadPacifica(): PacificaCreds | null {
  const account = process.env.PACIFICA_ACCOUNT?.trim();
  const raw = process.env.PACIFICA_AGENT_KEY?.trim();
  if (!account || !raw) return null;
  try {
    const bytes = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
    return { account, agent: Keypair.fromSecretKey(bytes) };
  } catch {
    return null;
  }
}

export function signRequest<D extends Record<string, Json>>(creds: PacificaCreds, type: string, data: D, now = Date.now(), expiryWindow = 30_000) {
  const msg = signingMessage(type, data, now, expiryWindow);
  const signature = bs58.encode(ed25519.sign(new TextEncoder().encode(msg), creds.agent.secretKey.slice(0, 32)));
  return { account: creds.account, agent_wallet: creds.agent.publicKey.toBase58(), signature, timestamp: now, expiry_window: expiryWindow, ...data };
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${PACIFICA_API}${path}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`Pacifica ${path}: ${j.error ?? r.status}`);
  return j.data as T;
}

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${PACIFICA_API}${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false || j.error) throw new Error(`Pacifica ${path}: ${typeof j.error === "string" ? j.error : JSON.stringify(j.error ?? r.status)}`);
  return (j.data ?? j) as T;
}

export interface PacificaMarket { symbol: string; lot_size: string; min_order_size: string; max_leverage: number; funding_rate: string; next_funding_rate: string }
export interface PacificaPrice { symbol: string; mark: string; mid: string; funding: string; next_funding: string }
export interface PacificaPosition { symbol: string; side: "bid" | "ask"; amount: string; entry_price: string; funding: string; liquidation_price: string | null; created_at: number }

export const markets = () => get<PacificaMarket[]>("/info");
export const prices = () => get<PacificaPrice[]>("/info/prices");
export const positions = (account: string) => get<PacificaPosition[]>(`/positions?account=${encodeURIComponent(account)}`);
export interface PacificaLevel { p: string; a: string; n: number }
/** Order book: l[0] are bids, l[1] are asks. */
export const book = (symbol: string) => get<{ s: string; l: [PacificaLevel[], PacificaLevel[]] }>(`/book?symbol=${encodeURIComponent(symbol)}`);
/** USD a market order on `side` could fill right now: a buy ("bid") lifts the asks, a sell ("ask") hits the bids. */
export async function depthUsd(symbol: string, side: "bid" | "ask") {
  const b = await book(symbol);
  return (b.l[side === "bid" ? 1 : 0] ?? []).reduce((s, x) => s + Number(x.p) * Number(x.a), 0);
}
export const accountInfo = (account: string) => get<Record<string, unknown>>(`/account?account=${encodeURIComponent(account)}`);

/** Round a token amount down to the market's lot size, as a decimal string. */
export function toLots(amount: number, lotSize: string) {
  const lot = Number(lotSize);
  if (!(lot > 0)) return String(amount);
  const decimals = (lotSize.split(".")[1] ?? "").replace(/0+$/, "").length;
  return (Math.floor(amount / lot) * lot).toFixed(decimals);
}

/** Market order signed by the agent key. side: "ask" opens or adds to a short, "bid" a long. */
export function marketOrder(creds: PacificaCreds, o: { symbol: string; amount: string; side: "bid" | "ask"; reduceOnly: boolean; slippagePct?: number }) {
  const data = { symbol: o.symbol, amount: o.amount, side: o.side, slippage_percent: String(o.slippagePct ?? 0.5), reduce_only: o.reduceOnly, client_order_id: randomUUID() };
  return post<{ order_id: number }>("/orders/create_market", signRequest(creds, "create_market_order", data));
}
