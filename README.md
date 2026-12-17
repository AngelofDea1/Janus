# Janus

[![ci](https://github.com/AngelofDea1/Janus/actions/workflows/ci.yml/badge.svg)](https://github.com/AngelofDea1/Janus/actions/workflows/ci.yml)

**Market-neutral funding yield on Solana, priced end to end with CoinGecko data.**

Janus is a stablecoin vault. It takes the side of a perpetual that funding pays, on a Solana perp DEX, and holds the opposite exposure at the same size: either the token itself from Solana DEX pools, or a long perp on a second Solana perp DEX. Price moves cancel out; the funding is the return. Every pair is priced net of every cost and risk-checked before the keeper touches it.

- **Live app:** https://janushq.xyz (Solana devnet)
- **Program:** [`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`](https://solscan.io/account/CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq?cluster=devnet)
- **Track:** Long Tail, Trading & Financial Markets with CoinGecko Data

## Try it in two minutes (no install)

1. Open [janushq.xyz/analytics](https://janushq.xyz/analytics). The monitor ranks every token on Solana perp DEXes by net APR after costs and refreshes every 30 seconds. Tap a row for both legs, the cost breakdown and every risk check.
2. Scroll to the Vault section: the "Live hedge on Pacifica testnet" card is the keeper's real position, read from Pacifica's API, next to the capital the vault says is deployed.
3. Open [Ledger](https://janushq.xyz/ledger): every harvest names the pair it priced and links to its Solana transaction.
4. To deposit: switch Phantom, Solflare or Backpack to devnet, get SOL at faucet.solana.com, open [Trade](https://janushq.xyz/app), claim test stablecoins, deposit, then request and claim a withdrawal (2-minute delay).

Machine-readable checks: [`/api/health`](https://janushq.xyz/api/health), [`/api/keeper/status`](https://janushq.xyz/api/keeper/status), [`/api/market/venues`](https://janushq.xyz/api/market/venues).

## The problem

Solana now has perp order books that pay funding every hour, and deep spot pools to hedge against. Nobody prices the two together. Funding screeners show a headline rate but not what it costs to capture: perp fees, bid-ask, pool fees and price impact can take days of funding to pay back, and many tokens only look attractive because their spot pool is too thin to hedge. Rates from venues that settle on different clocks get compared as if they were the same unit.

## What Janus does

| Page | What you get |
|---|---|
| **Analytics** | Every token on Solana perp DEXes in one live monitor with logos, search and filters. Tap a row for both legs, the full cost breakdown, every risk check, the token's rate on each venue, its Solana pools and 30 days of hedge risk. A position calculator projects any pair for your size and holding period. |
| **Trade** | Deposit USDC or USDT and receive jUSDC or jUSDT, request a withdrawal, claim test tokens from the program faucet. Real devnet transactions with decoded errors. |
| **Portfolio** | Value, earnings from your own on-chain history, a live withdrawal countdown and claim. |
| **Ledger** | Every harvest, deposit and withdrawal decoded from program events, 15 per page with token logos, linked to Solscan. |
| **Governance** | Admin, keeper, fees, caps, delay and insurance balances read live from the program, plus the path to mainnet. |
| **Docs, Blog** | Methodology, program reference, keeper rules. |

## Screenshots

| Live market monitor | Pair detail | Landing |
|---|---|---|
| ![Analytics: every token on Solana perp DEXes with funding, open interest and venues](docs/screenshots/analytics.png) | ![Pair detail: both legs, full cost breakdown and every risk check](docs/screenshots/pair-detail.png) | ![Landing page, live from Solana devnet](docs/screenshots/landing.png) |

## How CoinGecko API is used

CoinGecko data drives every number Janus shows and every trade the keeper makes. All calls run on the server (`janus-app/lib/server/coingecko.ts`); the key never reaches the browser.

| Endpoint | Used for |
|---|---|
| `GET /derivatives/exchanges/list` | Finding CoinGecko's id for each Solana perp DEX. |
| `GET /derivatives/exchanges/{id}?include_tickers=unexpired` | Every market on Pacifica, Phoenix, GMTrade and BULK: funding rate, open interest, bid-ask, basis, 24h volume, coin id. |
| `GET /coins/markets` (by id and by symbol) | Names, logos, prices and 24h change everywhere in the app; xStock lookup so stock perps get the right logo and a Solana spot leg. |
| `GET /coins/list?include_platform=true` | Each token's Solana mint. |
| `GET /onchain/networks/solana/dexes` | The Solana spot DEXes scanned. |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Each token's pools across every Solana DEX; the deepest USDC or USDT pool becomes the spot leg. |
| `GET /onchain/networks/solana/pools/multi/{pools}` | Pool fee tiers. |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | 30 days of hourly prices for hedge volatility and a liquidation-safe leverage cap. |

Every screen that shows CoinGecko data carries the attribution required by the CoinGecko attribution guide. A few perps track assets CoinGecko has no coin for (currencies, commodities, some stocks); those show the currency's flag from flagcdn or the listed company's logo from Financial Modeling Prep instead.

## How Solana is used

- **Anchor program** (`janus-program/`, 18 end-to-end tests on a local validator in CI): stablecoin vaults with PDA-owned share mints, vault and insurance token accounts; deposits, timelocked withdrawals, keeper-only harvests with an on-chain insurance cut and an on-chain harvest cap, and a devnet faucet. See [`janus-program/README.md`](janus-program/README.md).
- **Wallets:** Phantom, Solflare, Backpack and any Wallet Standard wallet. Users sign deposits, withdrawal requests, claims and faucet claims.
- **Keeper:** signs `harvest_yield` with a key that can do nothing else.
- **Reads straight from the chain:** vault state, user positions (`getProgramAccounts` with memcmp filters), and a ledger decoded from Anchor events in transaction logs. No database.
- **Both legs on Solana:** perps on Solana perp DEXes; spot legs priced from Solana DEX pools (routed through Jupiter on mainnet, paper-traded on devnet).

## Are the numbers right?

The pricing engine is `janus-app/lib/funding.ts`, pure functions with tests (`npm test`).

1. **One unit.** CoinGecko reports funding as a percent per settlement. Each rate is divided by its venue's interval (Pacifica and Phoenix settle hourly) to get percent per hour, then annualised with 8,760 hours.
2. **Pairs.** Spot vs perp: short the Solana perp paying the most, hold the same size of spot. Perp vs perp: short the higher rate, long the lower, across two Solana perp DEXes.
3. **Full round trip.** Taker fee to open and close each perp, its bid-ask (0.05% assumed when a venue reports none, never zero), the pool fee on both swaps (read from the pool's fee tier), and a constant-product price-impact upper bound.
4. **Net APR** = (gross hourly × hold − cost) ÷ hold × 8,760. **Breakeven** = cost ÷ gross hourly.
5. **Risk visible.** Blocked: perp legs under $100K open interest, funding that does not pay the short, costs that take longer than the 14-day hold to earn back, spot impact over 1%. Warned: size over 2% of open interest, wide bid-ask, large basis, thin pools, late breakeven. Each flag is shown next to the pair.
6. **Verified venues only.** The keeper trades only where the settlement interval and fees are confirmed from the venue's docs (Pacifica, Phoenix). GMTrade and BULK are shown as watch only. Drift (exploited April 2026) and Jupiter Perps (no funding rate) are excluded.

## Devnet: what is real and what is simulated

- **Real:** CoinGecko market data, every Solana transaction, balance, share price, insurance cut and ledger entry. USDC and USDT are the program's own devnet test mints, claimable in the app every 6 hours (Circle's devnet USDC is supported through `npm run vault:circle`).
- **Real, on a testnet:** the perp leg. When the pick has a Pacifica leg, the keeper holds it as a real position on Pacifica testnet (`test-api.pacifica.fi`), placed with an API agent key that signs orders and never sees the wallet key. Analytics shows the live position. See `lib/server/hedge.ts` and `lib/server/pacifica.ts`.
- **Simulated:** the spot leg, because Solana DEX pools have no devnet liquidity, and the PnL settled on-chain, which is priced from live mainnet CoinGecko data rather than testnet fills: the keeper computes what the best verified pair earned on 80% of vault assets since the last harvest, with costs spread over the hold, and settles that amount. Each harvest records the pair and its gross spread. When nothing passes, the keeper does nothing.

## Run it

Requires Node 20+.

```bash
cd janus-app
cp .env.example .env.local      # add COINGECKO_API_KEY; an RPC URL is optional
npm install
npm run dev                     # http://localhost:3000
npm run check                   # typecheck, lint, 23 tests (pricing maths, calculator, harvest cap, Pacifica signing and order sizing)
```

Keeper (needs the keeper keypair registered in the program config):

```bash
npm run keeper -- --dry         # show what it would do
npm run keeper:once             # one cycle
npm run keeper                  # every 30 minutes
```

End-to-end check against devnet with your own wallet (faucet, deposit, request, wait, claim). It withdraws only what it deposited:

```bash
SMOKE_KEYPAIR=~/.config/solana/id.json npm run smoke:devnet
```

Check the Pacifica perp leg (reads the account, and with `--trade` opens and closes a small SOL short):

```bash
npm run pacifica:check -- --trade
```

Create the Circle devnet USDC vault (one time, admin key), then set `NEXT_PUBLIC_JANUS_USDC_MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`:

```bash
ADMIN_KEYPAIR=../janus-program/keys/deployer.json npm run vault:circle
```

Seed both vaults (ordinary deposits, visible on the Ledger):

```bash
SEED_KEYPAIR=~/.config/solana/id.json npm run seed:devnet -- 5000
```

## Deploy

1. Import the repo on Vercel with root directory `janus-app`.
2. Set `COINGECKO_API_KEY`, `COINGECKO_API_PLAN`, `SOLANA_RPC_URL`, `KEEPER_SECRET_KEY` and `CRON_SECRET` (see `.env.example`).
3. Add repository secrets `JANUS_URL` and `CRON_SECRET` so `.github/workflows/keeper.yml` runs a keeper cycle every 30 minutes.

## API

| Route | Returns |
|---|---|
| `GET /api/market?notional=10000&hold=336` | Quotes, ranked pairs, tokens with logos, venues, stats |
| `GET /api/market/venues` | Which Solana perp DEXes CoinGecko tracks, markets used, spot DEXes scanned |
| `GET /api/market/hedge?pool=<address>` | 30 days of hourly pool prices, volatility, max short-leg leverage |
| `GET /api/vault` | Config, vaults, trailing APY, TVL history |
| `GET /api/ledger?kind=YieldHarvested&user=<address>` | Decoded program events with each event's asset and CoinGecko logo |
| `GET /api/logos?ids=usd-coin` or `?symbols=SOL,JUP` | CoinGecko logos |
| `GET /api/keeper/status` | Keeper key, balances, rules and a dry run of the next cycle |
| `POST /api/keeper/tick` | One keeper cycle (Bearer `CRON_SECRET`) |
| `GET /api/health` | Which integrations are configured |

## Built during the hackathon (from 1 December 2026)

Janus existed before as a vault on Arc, and the `janus_vault` program was deployed to devnet in October. New for this hackathon:

- The CoinGecko pricing engine: Solana perp DEX discovery, interval normalisation, spot-perp and perp-perp pairs, full round-trip costs, risk checks, tests.
- Solana spot-leg sizing from CoinGecko on-chain pools, xStock mapping for stock perps, hedge-risk analysis.
- The keeper that trades only verified pairs and settles on-chain, with its scheduled workflow.
- The rebuilt Solana frontend: one-page Analytics with a detail popup and position calculator, and Trade, Portfolio, Ledger and Governance reading and writing the chain directly.
- The live perp leg: a Pacifica client with Ed25519 request signing and API agent keys, and a keeper step that holds a real testnet position sized to the vault's deployed capital. It uses the best passing pair whose Pacifica order book can fill the size, and says which pairs it skipped and why.
- The end-to-end smoke test, seeding and Pacifica check scripts, program tests in CI, and optional support for Circle's devnet USDC (not switched on).

Harvests from the first keeper (Dec 7 to 8, priced before the CoinGecko engine and still routed through Drift) stay on-chain and are folded away on the Ledger as "Keeper v1 history".

## Known limitations

- **Devnet only.** Test stablecoins have no value. The program is unaudited.
- **The spot leg is paper-traded.** Solana DEX pools have no devnet liquidity to fill against.
- **Harvests are capped, but still trusted.** Since December 17 the program rejects any harvest above 50% APR on the vault's assets for the time since the last harvest, counting at most 7 days. That limits what a faulty or compromised keeper can pay, but the keeper still decides the amount within that cap.
- **Harvests are priced, not realised.** Each harvest settles what the pair earned at live mainnet rates on 80% of TVL. The Pacifica testnet position proves execution, but testnet prices and funding differ from mainnet, so its PnL is shown beside the vault rather than paid into it.
- **Two venues are verified.** Pacifica and Phoenix intervals and fees are confirmed. GMTrade and BULK are shown as watch only, and Drift (exploited April 2026) and Jupiter Perps (no funding rate) are excluded.
- **Seeded TVL.** The devnet vaults were seeded by the team's own wallets so the keeper has capital to price against.
- **CoinGecko plan.** The full market scan makes many on-chain pool calls, so a Pro key is recommended. `COINGECKO_API_PLAN=demo` points the client at the free Demo API, which is rate-limited.

## Moving to mainnet

The app is cluster-aware: set `NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta` and point the mints at Circle USDC and USDT; the faucet disappears. Before real funds: a Pacifica adapter with a trade-only agent key, Jupiter swaps for the spot leg, a venue allow-list and idle buffer in the program, a Squads multisig with a timelock for admin and upgrade authority, and an external audit with small caps raised in steps. See [`docs/SECURITY.md`](docs/SECURITY.md).

## Repository

```
janus-app/       Next.js app, API routes, keeper, tests
janus-program/   Anchor program, IDL, devnet setup and test scripts
docs/            Architecture and security notes
.github/         CI and the scheduled keeper
```

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

Yield is variable, can be negative and is not guaranteed. Not financial advice. MIT licensed.
