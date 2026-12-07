# ⚡ JANUS

**Automated Multi-Perp Funding Rate & DEX Arbitrage Protocol on Solana**

Janus is an automated decentralized vault that captures market-neutral yield from perpetual futures funding rates and spot basis spreads across Solana's deepest DEXes and perp protocols.

> **Migration Note:** Janus was recently migrated from Arc to **Solana** and is currently live on **Solana Devnet** (`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`).

Users deposit **USDC**, the protocol executes market-neutral arbitrage strategies on-chain, and distributes auto-compounding yield back to depositors. Gas fees are paid in native **SOL** (~$0.001 per transaction).

- **Target APY:** 20-50%+ (market-dependent)
- **Risk Profile:** Low (delta-neutral positions)
- **Accounting Token:** SPL-USDC (`EPjFWdd...` / Devnet `4zMMC...`)
- **Gas Token:** Native SOL (`0.000005 SOL` per execution)
- **Supported Wallets:** Phantom, Solflare, Backpack, and standard Solana browser wallets

---

## 🚀 Supported Solana Venues (10 Venues)

1. **Drift Protocol (v2)** – Orderbook + AMM with continuous hourly funding rates.
2. **Jupiter Perps (JLP)** – Dynamic borrowing & utilization rates.
3. **Flash Trade** – Pool-backed perpetuals with dynamic funding.
4. **Zeta Markets (ZX)** – CLOB-based perpetual futures on Solana.
5. **Adrena Protocol** – Transparent decentralized perp engine.
6. **Mango Markets (v4)** – Solana multi-asset margin and perp contracts.
7. **DecPerp** – Decentralized Solana perpetual contracts.
8. **Raydium (CLMM & CPMM)** – Concentrated liquidity pools for spot hedging.
9. **Orca Whirlpools** – High-efficiency spot concentrated liquidity.
10. **Meteora DLMM** – Dynamic fee pools for basis and volatility harvesting.

**Spot Aggregation:** Powered by **Jupiter v6 Ultra Routing** across all Solana pools.

---

## 🛠️ Quick Start (Local Development)

### 1. Launch the Frontend

```bash
cd janus-app
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the Janus Terminal, connect your Phantom/Solflare wallet on **Solana Devnet**, and deposit testnet USDC.

### 2. Run the Automated Solana Keeper Bot

```bash
cd janus-keeper
npm install
node keeper.js
```

The keeper bot will:
1. Scan funding rates across all 10 Solana venues.
2. Detect spreads exceeding the profit threshold.
3. Simulate/execute the delta-neutral trade on Solana Devnet.
4. Log verifiable transaction signatures with direct **Solscan** links (`https://solscan.io/tx/<signature>?cluster=devnet`).
5. Serve live metrics on `http://localhost:3002`.

---

## 📁 Repository Structure

```
JANUS/
├── janus-app/               # Next.js 16 (Turbopack) Solana Frontend
│   ├── app/                 # App Router (Trade, Portfolio, Analytics)
│   ├── components/          # Solana UI & Wallet Adapter Components
│   └── lib/                 # Solana RPC client, Jupiter API, constants
│
├── janus-keeper/            # Automated Node.js Keeper Engine
│   ├── keeper.js            # Solana Multi-Perp scanner & execution loop
│   ├── executions.json      # Verified Solana Devnet transaction log
│   └── .env                 # Devnet RPC configuration
│
└── README.md                # Protocol documentation
```

---

## 🏆 Long Tail Hackathon (Built from 1 Dec onwards)

### How CoinGecko API is used
- **Derivatives & Funding Benchmarks (`/api/v3/derivatives?include_tickers=unexpired`):** [janus-keeper/keeper.js](janus-keeper/keeper.js) fetches live perpetual funding rates, spot-perp basis, 24h volume, and open interest across global venues to benchmark Solana perp spreads and attach liquidity/risk metrics (`openInterestUsd`, `volume24hUsd`, `basisPct`) to every arbitrage opportunity.
- **Attribution:** Market data and benchmarks are attributed as **Powered by CoinGecko**.

### How Solana is used
- **On-Chain Anchor Vault (`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`):** Deployed on **Solana Devnet** ([janus-program](janus-program/programs/janus-vault/src/lib.rs)) with `USDC`/`USDT` vaults, `jUSDC`/`jUSDT` share tokens, timelocked withdrawal queues, insurance fee accounting, and a public Devnet faucet.
- **Automated Keeper:** [janus-keeper](janus-keeper/keeper.js) scans Solana perp & spot venues (including live Jupiter Perps `perps-api.jup.ag/v1/pool-info` and CoinGecko derivatives) and executes `harvest_yield` on Solana Devnet.
- **Wallet & Frontend:** [janus-app](janus-app) connects Phantom, Solflare, and Backpack wallets on Solana Devnet.

---

## 📜 License
MIT
