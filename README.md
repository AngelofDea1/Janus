# JANUS

**Automated Multi-Perp Funding Rate & DEX Arbitrage Protocol on Solana**

Janus is an automated decentralized vault that captures market-neutral yield from perpetual futures funding rates and spot basis spreads across Solana's deepest DEXes and perp protocols. Users deposit **USDC** or **USDT**, the protocol executes market-neutral arbitrage strategies on-chain, and distributes auto-compounding yield back to depositors.

> **Migration Note:** Janus was recently migrated from Arc to **Solana** and is currently live on **Solana Devnet** (Program ID: `CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`).

- **Target APY:** 20-50%+ (market-dependent)
- **Risk Profile:** Low (delta-neutral positions)
- **Accounting Token:** SPL-USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` / Devnet `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`)
- **Gas Token:** Native SOL (~0.000005 SOL per execution)
- **Supported Wallets:** Phantom, Solflare, Backpack, and standard Solana browser wallets

---

## What is Funding Rate Arbitrage?

Perpetual futures use funding rates to anchor perp prices to spot:
- When perps trade above spot: longs pay shorts (positive funding)
- When perps trade below spot: shorts pay longs (negative funding)

**The Arbitrage:** When Protocol A has +0.05% funding and Protocol B has +0.02% funding, there is a 0.03% spread to capture by:
1. Opening a short position on the higher-rate protocol
2. Hedging with an opposite long position on the lower-rate protocol (or spot via Jupiter)
3. Collecting the spread with zero directional risk (SOL/BTC price up or down does not matter)

---

## Supported Solana Venues (10 Venues)

1. **Drift Protocol (v2)** - Orderbook + AMM with continuous hourly funding rates
2. **Jupiter Perps (JLP)** - Dynamic borrowing and utilization rates
3. **Flash Trade** - Pool-backed perpetuals with dynamic funding
4. **Zeta Markets (ZX)** - CLOB-based perpetual futures on Solana
5. **Adrena Protocol** - Transparent decentralized perp engine
6. **Mango Markets (v4)** - Solana multi-asset margin and perp contracts
7. **DecPerp** - Decentralized Solana perpetual contracts
8. **Raydium (CLMM & CPMM)** - Concentrated liquidity pools for spot hedging
9. **Orca Whirlpools** - High-efficiency spot concentrated liquidity
10. **Meteora DLMM** - Dynamic fee pools for basis and volatility harvesting

**Spot Aggregation:** Powered by **Jupiter v6 Ultra Routing** across all Solana pools.

---

## Quick Start

### For Users (Solana Devnet)

1. **Connect Wallet:** Open the Janus app, connect Phantom, Solflare, or Backpack, and switch your wallet to **Solana Devnet**.
2. **Claim Devnet Tokens:** Grab Devnet SOL for gas and mint testnet USDC via the Circle Faucet (Solana Devnet) or the in-app Devnet faucet.
3. **Deposit USDC/USDT:** Enter any amount, sign the Solana transaction, and receive `jUSDC` or `jUSDT` vault share tokens.
4. **Earn & Withdraw:** The keeper bot monitors funding rates 24/7 and compounds yield into the vault. Request withdrawal anytime through the withdrawal queue.

### For Developers (Run Locally)

```bash
# 1. Clone the repo
git clone https://github.com/AngelofDea1/Janus.git
cd Janus

# 2. Launch the Frontend (Next.js 16)
cd janus-app
npm install
cp .env.example .env.local   # Add your Solana Devnet RPC if needed
npm run dev                  # http://localhost:3000

# 3. Start the Automated Solana Keeper Bot
cd ../janus-keeper
npm install
cp .env.example .env         # Add COINGECKO_API_KEY and SOLANA_RPC_URL
node keeper.js               # Scans every 30s, serves API on http://localhost:3002
```

---

## Repository Structure

```text
JANUS/
├── janus-program/           # Anchor smart contracts (Rust / Solana)
│   ├── programs/janus-vault/src/lib.rs   # Vault deposits, jUSDC/jUSDT shares, harvest_yield, withdrawal queue
│   ├── tests/               # Anchor integration tests
│   └── deployment.devnet.json
│
├── janus-keeper/            # Automated Node.js Keeper Engine
│   ├── keeper.js            # Multi-perp & CoinGecko scanner + Devnet execution loop
│   └── executions.json      # Verified Solana Devnet transaction log
│
├── janus-app/               # Next.js 16 (Turbopack) Solana Frontend
│   ├── app/                 # App Router (Trade, Portfolio, Analytics, Ledger, Docs, Blog)
│   ├── components/          # Solana UI & Wallet Adapter components
│   ├── hooks/               # Live on-chain vault & activity hooks (useJanusVault, useJanusActivity)
│   └── lib/                 # Solana RPC client, Anchor IDL, Jupiter API
│
└── README.md                # Protocol documentation
```

---

## Architecture

```text
+-----------------------------------+
| Users                             | Deposit USDC/USDT, receive jUSDC/jUSDT shares
+-----------------+-----------------+
                  |
                  v
+-----------------------------------+
| janus-vault (Anchor Program)      | Deployed on Solana Devnet
| - Accepts SPL-USDC / SPL-USDT     | CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq
| - Mints/burns share tokens        |
| - Timelocked withdrawal queue     |
| - 5% insurance fee accounting     |
+-----------------+-----------------+
                  |
                  v
+-----------------------------------+
| Keeper Bot (Node.js)              | Runs every 30 seconds
| 1. Fetch CoinGecko Derivatives    |
| 2. Scan 10 Solana Perp/Spot venues|
| 3. Detect delta-neutral spreads   |
| 4. Execute harvest_yield on Devnet|
| 5. Serve metrics on :3002         |
+-----------------+-----------------+
                  |
                  v
+-----------------------------------+
| Solana Perp & Spot Venues         |
| Drift, Jupiter Perps, Flash, Zeta |
| Adrena, Mango, Raydium, Orca      |
+-----------------------------------+
```

---

## Tech Stack

- **On-Chain Program:** Rust, Anchor Framework, SPL Token, Solana Devnet
- **Keeper Bot:** Node.js, `@solana/web3.js`, `@coral-xyz/anchor`, CoinGecko Pro API
- **Frontend:** Next.js 16 (Turbopack), React, TypeScript, TailwindCSS, `@solana/wallet-adapter-react`, Recharts

---

## Long Tail Hackathon (Built from 1 Dec onwards)

### How CoinGecko API is Used
- **Derivatives & Funding Benchmarks (`/api/v3/derivatives?include_tickers=unexpired`):** [janus-keeper/keeper.js](janus-keeper/keeper.js) queries CoinGecko Pro API (`pro-api.coingecko.com` with `x-cg-pro-api-key`) to fetch live perpetual funding rates, spot-perp basis, 24h volume, and open interest across global venues, benchmarking Solana perp spreads and attaching liquidity/risk metrics (`openInterestUsd`, `volume24hUsd`, `basisPct`) to every arbitrage opportunity.
- **Token Metadata (`/api/v3/coins/markets`):** [janus-app/app/api/token-logos/route.ts](janus-app/app/api/token-logos/route.ts) fetches market metadata and token logos.
- **Attribution:** Data is attributed as **Powered by CoinGecko** / **Data by Coingecko API**.

### How Solana is Used
- **On-Chain Anchor Vault (`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`):** Deployed on **Solana Devnet** with `USDC`/`USDT` vaults, `jUSDC`/`jUSDT` share tokens, timelocked withdrawal queues, insurance fee accounting, and a public Devnet faucet.
- **Automated Keeper:** Scans Solana perp and spot venues (including live Jupiter Perps `perps-api.jup.ag/v1/pool-info`) and executes `harvest_yield` on Solana Devnet with verifiable Solscan links.
- **Wallet & Frontend:** Connects Phantom, Solflare, and Backpack wallets on Solana Devnet and reads live `totalAssets` and `apyPct` directly from the on-chain vault.

---

## Security & Risk Management

- **Non-Custodial Anchor Vault:** All deposits, share minting, and withdrawals are enforced on-chain by the Anchor program.
- **Timelocked Withdrawal Queue:** Protects against flash-loan and share-inflation attacks.
- **Insurance Fund:** 5% of harvested arbitrage yield is routed to the on-chain insurance fund; 0% management fee.
- **Liquidity & Basis Checks:** Every opportunity is cross-checked against CoinGecko open interest and 24h volume before execution.
- **Key Hygiene:** API keys and keeper keypairs are stored strictly in `.env` / `.env.local` and excluded via `.gitignore`.

---

## Revenue Model

- **Management Fee:** 0%
- **Performance Fee:** 5% of generated arbitrage yield (routed to the Insurance Fund)
- **Depositor Net Yield:** 95% of harvested yield auto-compounded into `jUSDC` / `jUSDT`

---

## FAQ

- **Is this audited?** Not yet; Janus is currently deployed on **Solana Devnet** for testing and hackathon evaluation.
- **What is the minimum deposit?** No minimum on Devnet.
- **How are yields generated?** By capturing funding rate and spot-perp basis spreads across Solana perpetual and spot venues with delta-neutral positions.

---

## License

MIT License.
