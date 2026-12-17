/**
 * Janus keeper, devnet edition.
 *
 * Each tick:
 *  1. Reads live funding, basis and liquidity from CoinGecko and ranks hedged pairs net of costs.
 *  2. Picks the best pair that passes every risk check.
 *  3. Works out what that pair would have earned on the vault's deployed capital since the last harvest
 *     (paper-traded legs at live rates, entry and exit costs spread over the holding period).
 *  4. Settles that amount on-chain with `harvest_yield`; the program sends the insurance cut to the insurance account.
 *
 * The pick's Pacifica leg is held as a real position on Pacifica (testnet by default, see ./hedge.ts) when an
 * agent key is configured. Solana spot pools have no devnet liquidity, so the spot leg stays paper-traded, and the
 * PnL settled on devnet is computed from real mainnet market data. On mainnet, realised PnL replaces step 3.
 */
import { BN } from "../anchor";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { ASSETS, ASSET_LIST, CIRCLE_FAUCET, faucetKind, type AssetSymbol } from "../config";
import { accruedPnl, type Opportunity } from "../funding";
import { claimPda, configPda, fetchConfig, fetchVault, getProgram, insurancePda, vaultPda, vaultTokensPda, faucetReadyAt } from "../vault";
import { serverConnection } from "./chain";
import { getMarket } from "./market";
import { getEvents } from "./chain";
import { accrualStart, onchainHarvestCap, type DepositEvent } from "../accrual";
import { syncHedge, type HedgeState } from "./hedge";

export const KEEPER_RULES = {
  /** Share of vault assets the keeper deploys; the rest stays idle for withdrawals. */
  deployRatio: 0.8,
  /** Never settle more than this share of TVL in one harvest. */
  maxHarvestShare: 0.002,
  /** Harvest at most once per this many hours per vault. */
  minHoursBetween: 0.25,
  /** Accrue at most this many hours in one harvest (covers keeper downtime without a jump). */
  maxHoursPerHarvest: 24,
  /** Ignore pairs below this net APR. */
  minNetAprPct: 2,
};

export function loadKeeper(): Keypair | null {
  const raw = process.env.KEEPER_SECRET_KEY?.trim();
  if (!raw) return null;
  try {
    return raw.startsWith("[") ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw))) : Keypair.fromSecretKey(bs58.decode(raw));
  } catch {
    return null;
  }
}

export const routeLabel = (o: Opportunity) =>
  (o.long ? `${o.asset} short ${o.short.venue.name} / long ${o.long.venue.name}` : `${o.asset} short ${o.short.venue.name} / long ${o.spot?.dex ?? "Solana"} spot`).slice(0, 64);

export interface TickResult {
  ok: boolean;
  dryRun: boolean;
  keeper: string | null;
  pick: { route: string; asset: string; type: string; grossAprPct: number; netAprPct: number; breakevenHours: number } | null;
  actions: { asset: AssetSymbol; status: "harvested" | "skipped" | "would-harvest" | "error"; reason?: string; amount?: number; signature?: string; hours?: number }[];
  notes: string[];
  /** The live perp leg on Pacifica, when PACIFICA_* is configured. */
  hedge?: HedgeState;
}

export async function tick({ dryRun = false }: { dryRun?: boolean } = {}): Promise<TickResult> {
  const keeper = loadKeeper();
  const res: TickResult = { ok: true, dryRun, keeper: keeper?.publicKey.toBase58() ?? null, pick: null, actions: [], notes: [] };
  const conn = serverConnection();

  const config = await fetchConfig(conn);
  if (config.paused) { res.notes.push("Vault is paused; nothing to do"); return res; }
  if (!keeper) { res.notes.push("KEEPER_SECRET_KEY is not set; running as a dry run"); dryRun = true; res.dryRun = true; }
  else if (keeper.publicKey.toBase58() !== config.keeper && keeper.publicKey.toBase58() !== config.admin) {
    res.ok = false; res.notes.push(`This key is not the program's keeper (${config.keeper})`); return res;
  }

  const market = await getMarket();
  // only venues whose settlement interval and fees are confirmed
  const passing = market.opportunities.filter((o) => o.tradable && o.verified && o.netAprPct >= KEEPER_RULES.minNetAprPct);
  const pick = passing[0];
  // hold the pick's Pacifica leg as a real position (testnet by default), sized to the same deployed capital the
  // harvest maths uses; with no pick, hold nothing
  const tvls = await Promise.all(ASSET_LIST.map((a) => fetchVault(conn, a.symbol).then((v) => v?.tvl ?? 0).catch(() => 0)));
  res.hedge = await syncHedge(passing.map((o) => ({ short: o.short, long: o.long, route: routeLabel(o) })), dryRun, tvls.reduce((s, x) => s + x, 0) * KEEPER_RULES.deployRatio);
  if (!pick) { res.notes.push("No pair on a verified Solana venue clears the risk checks and the minimum net APR right now"); return res; }
  res.pick = { route: routeLabel(pick), asset: pick.asset, type: pick.type, grossAprPct: pick.grossAprPct, netAprPct: pick.netAprPct, breakevenHours: pick.breakevenHours };

  if (keeper && !dryRun) {
    const sol = await conn.getBalance(keeper.publicKey);
    if (sol < 0.01 * LAMPORTS_PER_SOL) { res.ok = false; res.notes.push("Keeper is low on SOL for fees"); return res; }
  }

  // instructions are built here and signed with the keypair below, so the provider wallet never signs
  const program = getProgram(conn);

  // deposits into an empty vault reset the accrual clock, so a fresh deposit is never paid for hours it was not there
  let deposits: DepositEvent[] = [];
  try { deposits = (await getEvents(60)).filter((e): e is Extract<typeof e, { kind: "Deposited" }> => e.kind === "Deposited"); }
  catch { res.notes.push("Could not read recent deposits; accruing from the last harvest"); }

  for (const a of ASSET_LIST) {
    try {
      const v = await fetchVault(conn, a.symbol);
      if (!v || v.tvl <= 0) { res.actions.push({ asset: a.symbol, status: "skipped", reason: "Vault is empty" }); continue; }
      const start = accrualStart(v.lastHarvest, v.address, deposits);
      const since = start > 0 ? (Date.now() - start) / 3600e3 : 1;
      if (since < KEEPER_RULES.minHoursBetween) { res.actions.push({ asset: a.symbol, status: "skipped", reason: "Harvested recently" }); continue; }
      const hours = Math.min(since, KEEPER_RULES.maxHoursPerHarvest);
      const pnl = accruedPnl(pick, v.tvl * KEEPER_RULES.deployRatio, hours, market.assumptions);
      // stay just under the program's own cap, so a high-rate pick is trimmed instead of rejected on-chain
      const amount = Math.min(pnl, v.tvl * KEEPER_RULES.maxHarvestShare, onchainHarvestCap(v.tvl, v.lastHarvest) * 0.99);
      const base = new BN(Math.floor(amount * 10 ** v.decimals).toString());
      if (base.lten(0)) { res.actions.push({ asset: a.symbol, status: "skipped", reason: "Accrued PnL is not positive", hours }); continue; }
      if (dryRun || !keeper) { res.actions.push({ asset: a.symbol, status: "would-harvest", amount, hours }); continue; }

      const keeperAta = getAssociatedTokenAddressSync(ASSETS[a.symbol].mint, keeper.publicKey);
      let bal = 0;
      try { bal = Number((await conn.getTokenAccountBalance(keeperAta)).value.amount); } catch { /* no account yet */ }
      const tx = new Transaction();
      if (bal < Number(base.toString())) {
        // devnet: top the keeper's yield wallet up from the program faucet (10,000 test tokens every 6 hours).
        // Circle USDC cannot be minted by the program: fund the keeper at faucet.circle.com instead.
        if (faucetKind(a.symbol) === "circle") { res.actions.push({ asset: a.symbol, status: "skipped", reason: `Keeper needs Circle devnet USDC for yield: send some to ${keeper.publicKey.toBase58()} from ${CIRCLE_FAUCET}` }); continue; }
        const ready = faucetKind(a.symbol) === "program" && (await faucetReadyAt(conn, keeper.publicKey, ASSETS[a.symbol].mint)) <= Date.now();
        if (!ready) { res.actions.push({ asset: a.symbol, status: "skipped", reason: "Keeper yield wallet is empty and the faucet is cooling down" }); continue; }
        tx.add(await program.methods.faucet().accountsPartial({ user: keeper.publicKey, config: configPda(), mint: ASSETS[a.symbol].mint, userToken: keeperAta, claim: claimPda(ASSETS[a.symbol].mint, keeper.publicKey) }).instruction());
      } else {
        tx.add(createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, keeperAta, keeper.publicKey, ASSETS[a.symbol].mint));
      }
      const vault = vaultPda(ASSETS[a.symbol].mint);
      tx.add(await program.methods
        .harvestYield(base, Math.max(0, Math.round(pick.grossAprPct * 100)), routeLabel(pick))
        .accountsPartial({ keeper: keeper.publicKey, config: configPda(), vault, vaultTokens: vaultTokensPda(vault), insuranceTokens: insurancePda(vault), keeperAsset: keeperAta })
        .instruction());
      const signature = await sendAndConfirmTransaction(conn, tx, [keeper], { commitment: "confirmed" });
      res.actions.push({ asset: a.symbol, status: "harvested", amount, hours, signature });
    } catch (e) {
      res.ok = false;
      res.actions.push({ asset: a.symbol, status: "error", reason: e instanceof Error ? e.message.slice(0, 200) : String(e) });
    }
  }
  return res;
}
