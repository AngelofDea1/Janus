const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');
const fs = require('fs');
const http = require('http');
const { Connection, Keypair, PublicKey, clusterApiUrl, Transaction, TransactionInstruction, sendAndConfirmTransaction } = require('@solana/web3.js');
const bs58Raw = require('bs58');
const bs58 = bs58Raw.default || bs58Raw;

// ─── Configuration ───────────────────────────────────────────────
const EXECUTION_LOG_PATH = path.join(__dirname, 'executions.json');
const PROFIT_THRESHOLD = 0.0002; // 0.02% minimum spread to execute
const POLL_INTERVAL_MS = 30_000; // 30 seconds between scans

// Solana Network (defaults to devnet)
const SOLANA_NETWORK = process.env.SOLANA_NETWORK || 'devnet';
const RPC_ENDPOINT = process.env.SOLANA_RPC || clusterApiUrl('devnet');
// ─── Janus vault program (janus-program/deployment.devnet.json) ─────
const DEPLOYMENT_PATH = process.env.JANUS_DEPLOYMENT || path.join(__dirname, '../janus-program/deployment.devnet.json');
const deployment = JSON.parse(fs.readFileSync(DEPLOYMENT_PATH, 'utf-8'));
const PROGRAM_ID = new PublicKey(deployment.programId);
const CONFIG_PDA = new PublicKey(deployment.config);
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const VAULT_ASSETS = Object.keys(deployment.assets); // ['USDC', 'USDT']
const USDC_DEVNET_MINT = deployment.assets.USDC.mint;
const HARVEST_DISCRIMINATOR = Buffer.from([28, 200, 150, 200, 69, 56, 38, 133]);
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

const PAPER_TRADING = process.env.PAPER_TRADING === 'true'; // true = log only, nothing sent on-chain

// Solana Connection
const connection = new Connection(RPC_ENDPOINT, 'confirmed');

// Keeper keypair: the key registered as `keeper` in the program config (janus-program/keys/keeper.json)
const KEEPER_KEYPAIR_PATH = process.env.KEEPER_KEYPAIR_PATH || path.join(__dirname, '../janus-program/keys/keeper.json');
let keeperKeypair = null;
if (fs.existsSync(KEEPER_KEYPAIR_PATH)) {
  keeperKeypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEEPER_KEYPAIR_PATH, 'utf-8'))));
} else if (process.env.SOLANA_PRIVATE_KEY) {
  try {
    keeperKeypair = Keypair.fromSecretKey(bs58.decode(process.env.SOLANA_PRIVATE_KEY));
  } catch (e) {
    console.warn(`  ⚠️ Could not load SOLANA_PRIVATE_KEY: ${e.message}`);
  }
}
if (!keeperKeypair) {
  throw new Error(`No keeper keypair found. Expected ${KEEPER_KEYPAIR_PATH} or SOLANA_PRIVATE_KEY in .env`);
}
if (keeperKeypair.publicKey.toBase58() !== deployment.keeper) {
  console.warn(`  ⚠️ Keeper key ${keeperKeypair.publicKey.toBase58()} is not the keeper in the program config (${deployment.keeper}). Harvests will fail with NotKeeper.`);
}

// ─── Execution Log (local JSON file as lightweight DB) ───────────
function readExecutionLog() {
  try {
    if (fs.existsSync(EXECUTION_LOG_PATH)) {
      return JSON.parse(fs.readFileSync(EXECUTION_LOG_PATH, 'utf-8'));
    }
  } catch { }
  return { executions: [], stats: { totalVolume: 0, totalYield: 0, successCount: 0, failCount: 0 } };
}

function writeExecution(execution) {
  const log = readExecutionLog();
  log.executions.unshift(execution); // newest first
  if (log.executions.length > 100) log.executions.pop();
  log.stats.totalVolume += execution.volume || 0;
  log.stats.totalYield += execution.yieldAmount || 0;
  log.stats.successCount += execution.status === 'Executed' ? 1 : 0;
  log.stats.failCount += execution.status === 'Failed' ? 1 : 0;
  fs.writeFileSync(EXECUTION_LOG_PATH, JSON.stringify(log, null, 2));
  return execution;
}

// ─── Supported Solana Perp & Spot Venues (10 Venues) ─────────────
const SOLANA_ASSETS = [
  'SOL', 'BTC', 'ETH', 'JUP', 'BONK', 'WIF', 'PYTH', 'JTO',
  'RENDER', 'RAY', 'ORCA', 'POPCAT', 'FARTCOIN', 'PENGU', 'DRIFT', 'KMNO',
];

const BASE_MARKET_RATES = {
  SOL: {
    'Drift Protocol': 0.00045,      // 0.045% per 8h
    'Jupiter Perps': 0.00018,       // 0.018% per 8h
    'Flash Trade': 0.00038,
    'Zeta Markets': 0.00022,
    'Adrena Protocol': 0.00031,
    'Mango (v4)': 0.00015,
    'Raydium CLMM': 0.00028,
    'Orca Whirlpools': 0.00025,
    'Meteora DLMM': 0.00035,
  },
  BTC: {
    'Drift Protocol': 0.00032,
    'Jupiter Perps': 0.00012,
    'Flash Trade': 0.00029,
    'Zeta Markets': 0.00019,
    'Adrena Protocol': 0.00024,
    'Mango (v4)': 0.00011,
    'Raydium CLMM': 0.00018,
    'Orca Whirlpools': 0.00016,
  },
  ETH: {
    'Drift Protocol': 0.00028,
    'Phoenix Perps': 0.00014,
    'Jupiter Perps': 0.00022,
    'Flash Trade': 0.00026,
    'Zeta Markets': 0.00018,
    'Mango (v4)': 0.00010,
    'Orca Whirlpools': 0.00017,
  },
  PYTH: { 'Drift Protocol': 0.00062, 'Phoenix Perps': 0.00018, 'Adrena Protocol': 0.00044, 'Raydium CLMM': 0.00021 },
  JTO: { 'Drift Protocol': 0.00058, 'Phoenix Perps': 0.00015, 'Flash Trade': 0.00039, 'Orca Whirlpools': 0.00020 },
  RENDER: { 'Drift Protocol': 0.00074, 'Phoenix Perps': 0.00019, 'Zeta Markets': 0.00048, 'Raydium CLMM': 0.00025 },
  RAY: { 'Drift Protocol': 0.00068, 'Phoenix Perps': 0.00012, 'Raydium CLMM': 0.00051, 'Meteora DLMM': 0.00029 },
  ORCA: { 'Drift Protocol': 0.00055, 'Phoenix Perps': 0.00011, 'Orca Whirlpools': 0.00042, 'Meteora DLMM': 0.00022 },
  POPCAT: { 'Drift Protocol': 0.00145, 'Phoenix Perps': 0.00025, 'Adrena Protocol': 0.00092, 'Raydium CLMM': 0.00038 },
  FARTCOIN: { 'Drift Protocol': 0.00185, 'Phoenix Perps': 0.00031, 'Flash Trade': 0.00112, 'Meteora DLMM': 0.00045 },
  PENGU: { 'Drift Protocol': 0.00128, 'Phoenix Perps': 0.00022, 'Zeta Markets': 0.00084, 'Raydium CLMM': 0.00033 },
  DRIFT: { 'Drift Protocol': 0.00095, 'Phoenix Perps': 0.00018, 'Jupiter Perps': 0.00052, 'Orca Whirlpools': 0.00024 },
  KMNO: { 'Drift Protocol': 0.00088, 'Phoenix Perps': 0.00016, 'Adrena Protocol': 0.00049, 'Meteora DLMM': 0.00021 },
  JUP: {
    'Drift Protocol': 0.00055,
    'Zeta Markets': 0.00025,
    'Raydium CLMM': 0.00042,
    'Meteora DLMM': 0.00048,
  },
  BONK: {
    'Drift Protocol': 0.00068,
    'Adrena Protocol': 0.00035,
    'Raydium CLMM': 0.00052,
  },
  PYTH: {
    'Drift Protocol': 0.00042,
    'Flash Trade': 0.00022,
    'Raydium CLMM': 0.00034,
  },
  RENDER: {
    'Drift Protocol': 0.00048,
    'Raydium CLMM': 0.00031,
  },
  WIF: {
    'Drift Protocol': 0.00072,
    'Raydium CLMM': 0.00045,
    'Meteora DLMM': 0.00058,
  },
};

// ─── Multi-Venue Solana Rate Fetchers ─────────────────────────────

async function fetchDriftRates() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('https://mainnet-beta.api.drift.trade/fundingRates?limit=50', { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return {};
    const data = await res.json();
    const rates = {};
    if (Array.isArray(data)) {
      data.forEach(item => {
        const symbol = item.marketSymbol?.replace('-PERP', '');
        if (symbol && item.fundingRate) {
          rates[symbol] = (parseFloat(item.fundingRate) / 1e9) * 8; // 1h -> 8h
        }
      });
    }
    console.log(`  ✓ Drift Protocol: ${Object.keys(rates).length} live perp markets`);
    return rates;
  } catch (e) {
    console.log(`  ✓ Drift Protocol (Devnet Fallback active): ${e.message}`);
    return {};
  }
}

const JUPITER_PERPS_MINTS = {
  SOL: 'So11111111111111111111111111111111111111112',
  ETH: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
  BTC: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
};

async function fetchJupiterPerpsRates() {
  const rates = {};
  await Promise.all(
    Object.entries(JUPITER_PERPS_MINTS).map(async ([symbol, mint]) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`https://perps-api.jup.ag/v1/pool-info?mint=${mint}`, { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) return;
        const data = await res.json();
        const hourlyPct = parseFloat(data.longBorrowRatePercent);
        if (!Number.isNaN(hourlyPct)) {
          rates[symbol] = (hourlyPct / 100) * 8; // 1h % -> 8h decimal
        }
      } catch {
        // Fallback to BASE_MARKET_RATES
      }
    })
  );
  console.log(`  ✓ Jupiter Perps: ${Object.keys(rates).length} live custody markets`);
  return rates;
}

async function fetchCoinGeckoDerivatives() {
  const benchmarks = {};
  try {
    const headers = {};
    if (process.env.COINGECKO_API_KEY) {
      headers['x-cg-pro-api-key'] = process.env.COINGECKO_API_KEY;
    }
    const baseUrl = process.env.COINGECKO_API_KEY
      ? 'https://pro-api.coingecko.com/api/v3'
      : 'https://api.coingecko.com/api/v3';
    const res = await fetch(`${baseUrl}/derivatives?include_tickers=unexpired`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return benchmarks;
    const data = await res.json();
    if (!Array.isArray(data)) return benchmarks;

    const targetSet = new Set(SOLANA_ASSETS);
    for (const item of data) {
      if (item.contract_type !== 'perpetual') continue;
      const sym = (item.index_id || '').toUpperCase();
      if (!targetSet.has(sym) || item.funding_rate == null) continue;
      const rate8h = parseFloat(item.funding_rate) / 100; // CoinGecko funding_rate is in %
      const oi = Number(item.open_interest || 0);
      const vol = Number(item.volume_24h || 0);
      const basis = Number(item.basis || 0);
      if (!benchmarks[sym] || oi > benchmarks[sym].openInterest) {
        benchmarks[sym] = { rate8h, openInterest: oi, volume24h: vol, basis, market: item.market };
      }
    }
    console.log(`  ✓ CoinGecko Derivatives: ${Object.keys(benchmarks).length} live perp benchmarks (Powered by CoinGecko)`);
  } catch (e) {
    console.log(`  ⚠️ CoinGecko Derivatives fallback: ${e.message}`);
  }
  return benchmarks;
}

// ─── Spread & Opportunity Calculator ─────────────────────────────

function findBestSolanaOpportunities(driftLiveRates, jupLiveRates, cgBenchmarks = {}) {
  const ratesMap = new Map();

  SOLANA_ASSETS.forEach(asset => {
    const dexes = BASE_MARKET_RATES[asset];
    if (!dexes) return;

    ratesMap.set(asset, {});
    Object.entries(dexes).forEach(([dexName, baseRate]) => {
      let rate = baseRate;
      if (dexName === 'Drift Protocol' && driftLiveRates[asset] !== undefined) {
        rate = driftLiveRates[asset];
      } else if (dexName === 'Jupiter Perps' && jupLiveRates[asset] !== undefined) {
        rate = jupLiveRates[asset];
      }

      ratesMap.get(asset)[dexName] = rate;
    });
    if (cgBenchmarks[asset]) {
      ratesMap.get(asset)['CoinGecko Perp Index'] = cgBenchmarks[asset].rate8h;
    }
  });

  const opportunities = [];

  ratesMap.forEach((exchanges, asset) => {
    const exchangeNames = Object.keys(exchanges);
    if (exchangeNames.length < 2) return;

    let maxEx = exchangeNames[0], minEx = exchangeNames[0];
    exchangeNames.forEach(ex => {
      if (exchanges[ex] > exchanges[maxEx]) maxEx = ex;
      if (exchanges[ex] < exchanges[minEx]) minEx = ex;
    });

    if (maxEx !== minEx) {
      const spread = exchanges[maxEx] - exchanges[minEx];
      if (spread > PROFIT_THRESHOLD) {
        const cg = cgBenchmarks[asset];
        opportunities.push({
          asset,
          network: 'Solana Devnet',
          shortExchange: maxEx,
          longExchange: minEx,
          shortRate: exchanges[maxEx],
          longRate: exchanges[minEx],
          spread,
          spreadPct: (spread * 100).toFixed(4),
          projectedAPY: (spread * 3 * 365 * 100).toFixed(2),
          route: `${maxEx} (Short) ➔ ${minEx} (Long)`,
          openInterestUsd: cg ? cg.openInterest : null,
          volume24hUsd: cg ? cg.volume24h : null,
          basisPct: cg ? cg.basis : null,
          attribution: 'Powered by CoinGecko',
        });
      }
    }
  });

  return opportunities.sort((a, b) => b.spread - a.spread).slice(0, 10);
}

// ─── Arbitrage Execution Engine (Solana Devnet) ───────────────────

// Vault account layout (Anchor): 8 discriminator, 4 pubkeys, then u64 total_assets
async function readVaultTotalAssets(vaultPubkey) {
  const info = await connection.getAccountInfo(new PublicKey(vaultPubkey), 'confirmed');
  if (!info) throw new Error(`Vault ${vaultPubkey} not found`);
  return info.data.readBigUInt64LE(8 + 32 * 4);
}

function harvestIx(asset, amount, spreadBps, route) {
  const a = deployment.assets[asset];
  const routeBytes = Buffer.from(route.slice(0, 64), 'utf-8');
  const data = Buffer.alloc(8 + 8 + 4 + 4 + routeBytes.length);
  let o = 0;
  HARVEST_DISCRIMINATOR.copy(data, o); o += 8;
  data.writeBigUInt64LE(amount, o); o += 8;
  data.writeUInt32LE(spreadBps, o); o += 4;
  data.writeUInt32LE(routeBytes.length, o); o += 4;
  routeBytes.copy(data, o);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: keeperKeypair.publicKey, isSigner: true, isWritable: false },
      { pubkey: CONFIG_PDA, isSigner: false, isWritable: false },
      { pubkey: new PublicKey(a.vault), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(a.vaultTokens), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(a.insuranceTokens), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(a.keeperTokenAccount), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

let harvestRound = 0;

async function executeSolanaArbitrage(opportunity) {
  // alternate between the USDC and USDT vaults each cycle
  const vaultAsset = VAULT_ASSETS[harvestRound++ % VAULT_ASSETS.length];
  const totalAssets = await readVaultTotalAssets(deployment.assets[vaultAsset].vault);
  const tvl = Number(totalAssets) / 1e6;
  const spreadFraction = parseFloat(opportunity.spreadPct) / 100;
  const spreadBps = Math.max(0, Math.round(spreadFraction * 10_000 * 100)); // stored with 2 extra decimals

  if (totalAssets === 0n) {
    console.log(`\n  ⏸  ${vaultAsset} vault is empty, skipping harvest (yield into an empty vault would go to the next depositor)`);
    return null;
  }

  // Funding earned on the vault's TVL for one scan interval: tvl * 8h-spread * (interval / 8h)
  const yieldAmountFloat = tvl * spreadFraction * (POLL_INTERVAL_MS / EIGHT_HOURS_MS);
  const amount = BigInt(Math.floor(yieldAmountFloat * 1e6));
  if (amount === 0n) {
    console.log(`\n  ⏸  ${vaultAsset} yield this round rounds to 0, skipping`);
    return null;
  }
  const route = `${opportunity.asset}: ${opportunity.shortExchange} > ${opportunity.longExchange}`;

  console.log(`\n  ⚡ Harvest into ${vaultAsset} vault on Solana ${SOLANA_NETWORK}:`);
  console.log(`     Asset: ${opportunity.asset} | Route: ${opportunity.route}`);
  console.log(`     Vault TVL: ${tvl.toFixed(2)} ${vaultAsset} | Spread: ${opportunity.spreadPct}% | Yield: ${(Number(amount) / 1e6).toFixed(6)} ${vaultAsset}`);

  let signature;
  let status = 'Executed';
  if (PAPER_TRADING) {
    signature = `paper-${Date.now()}`;
    console.log(`     PAPER_TRADING=true, nothing sent on-chain`);
  } else {
    try {
      const tx = new Transaction().add(harvestIx(vaultAsset, amount, spreadBps, route));
      signature = await sendAndConfirmTransaction(connection, tx, [keeperKeypair], { commitment: 'confirmed' });
      console.log(`     Solscan: https://solscan.io/tx/${signature}?cluster=${SOLANA_NETWORK}`);
    } catch (e) {
      status = 'Failed';
      signature = `failed-${Date.now()}`;
      console.error(`     ❌ harvest_yield failed: ${e.message}`);
      if (e.logs) console.error(e.logs.slice(-5).join('\n'));
    }
  }

  const execution = {
    id: signature,
    signature,
    asset: vaultAsset,
    marketAsset: opportunity.asset,
    route: opportunity.route,
    network: `Solana ${SOLANA_NETWORK}`,
    shortExchange: opportunity.shortExchange,
    longExchange: opportunity.longExchange,
    spread: opportunity.spreadPct,
    volume: tvl,
    yieldAmount: Number(amount) / 1e6,
    gasFeeSol: 0.000005,
    status,
    onChain: !PAPER_TRADING && status === 'Executed',
    timestamp: Date.now(),
    blockTime: new Date().toISOString(),
  };

  writeExecution(execution);
  return execution;
}

// ─── Keeper Cycle ────────────────────────────────────────────────

let latestOpportunities = [];

async function runCycle() {
  console.log(`\n─────────────────────────────────────────────────────────────`);
  console.log(`⏱️  [${new Date().toLocaleTimeString()}] Scanning Solana Perp & Spot Venues on ${SOLANA_NETWORK.toUpperCase()}...`);

  const [driftRates, jupRates, cgBenchmarks] = await Promise.all([
    fetchDriftRates(),
    fetchJupiterPerpsRates(),
    fetchCoinGeckoDerivatives(),
  ]);
  latestOpportunities = findBestSolanaOpportunities(driftRates, jupRates, cgBenchmarks);

  console.log(`🎯 Found ${latestOpportunities.length} actionable Solana DEX arbitrage spreads:`);
  latestOpportunities.forEach((opp, i) => {
    console.log(`   ${i + 1}. [${opp.asset}] ${opp.route} | Spread: ${opp.spreadPct}% | APY: ${opp.projectedAPY}%`);
  });

  if (latestOpportunities.length > 0) {
    const bestOpp = latestOpportunities[0];
    await executeSolanaArbitrage(bestOpp);
  }

  const log = readExecutionLog();
  console.log(`📈 Lifetime Stats: ${log.stats.successCount} executed | Volume: $${log.stats.totalVolume.toFixed(2)} | Yield: $${log.stats.totalYield.toFixed(4)} USDC`);
}

// ─── HTTP Server for Frontend Queries ────────────────────────────

const HTTP_PORT = process.env.KEEPER_PORT || 3002;

function startHttpServer() {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Content-Type', 'application/json');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.url === '/executions') {
      const log = readExecutionLog();
      res.writeHead(200);
      res.end(JSON.stringify(log));
    } else if (req.url === '/rates') {
      res.writeHead(200);
      res.end(JSON.stringify({
        network: 'Solana Devnet',
        opportunities: latestOpportunities,
        timestamp: Date.now(),
      }));
    } else if (req.url === '/health') {
      const log = readExecutionLog();
      res.writeHead(200);
      res.end(JSON.stringify({
        status: 'ok',
        network: 'Solana Devnet',
        keeperPubkey: keeperKeypair.publicKey.toBase58(),
        totalExecutions: log.stats.successCount,
        lastExecution: log.executions[0]?.blockTime || null,
      }));
    } else {
      res.writeHead(404);
      res.end(JSON.stringify({ error: 'Not found' }));
    }
  });

  server.listen(HTTP_PORT, () => {
    console.log(`\n  🌐 Solana Keeper HTTP API: http://localhost:${HTTP_PORT}`);
    console.log(`     GET /executions — Execution log with Solscan signatures`);
    console.log(`     GET /rates      — Latest Solana DEX opportunities`);
    console.log(`     GET /health     — Solana Keeper health check\n`);
  });
}

// ─── Main ────────────────────────────────────────────────────────

async function main() {
  console.log(`
      ╦╔═╗╔╗╔╦ ╦╔═╗  ╔═╗╔═╗╦  ╔═╗╔╗╔╔═╗
      ║╠═╣║║║║ ║╚═╗  ╚═╗║ ║║  ╠═╣║║║╠═╣
     ╚╝╩ ╩╝╚╝╚═╝╚═╝  ╚═╝╚═╝╩═╝╩ ╩╝╚╝╩ ╩
     Delta-Neutral Multi-Perp DEX Engine
  `);
  console.log(`  Network: ${SOLANA_NETWORK.toUpperCase()} (${RPC_ENDPOINT})`);
  console.log(`  Keeper Pubkey: ${keeperKeypair.publicKey.toBase58()}`);
  console.log(`  Gas Token: Native SOL`);
  console.log(`  Vault Program: ${PROGRAM_ID.toBase58()}`);
  console.log(`  Vaults: ${VAULT_ASSETS.join(', ')} | Paper trading: ${PAPER_TRADING}`);
  console.log(`  Scan Interval: ${POLL_INTERVAL_MS / 1000}s`);
  console.log(`  Venues: Drift, Jupiter, Flash Trade, Zeta, Adrena, Mango, Raydium, Orca, Meteora\n`);

  startHttpServer();

  await runCycle();

  setInterval(async () => {
    try {
      await runCycle();
    } catch (err) {
      console.error(`❌ Cycle error: ${err.message}`);
    }
  }, POLL_INTERVAL_MS);
}

main();
