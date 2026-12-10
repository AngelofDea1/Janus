# Janus

Market-neutral funding-rate arbitrage on Solana, priced with live CoinGecko data.

Deposit USDC or USDT into a Solana vault and receive jUSDC or jUSDT. A keeper scans perpetual funding rates across ten venues, prices every hedged pair net of a full round trip of costs, blocks anything that fails a risk check, and settles the result into the vault on-chain. The jUSDC price rises with each harvest.

- Live app: https://janushq.xyz
- Program (devnet): [`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`](https://solscan.io/account/CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq?cluster=devnet)
- Track: Long Tail, Trading & Financial Markets with CoinGecko Data

## The problem

Funding-rate screeners compare raw numbers, but venues settle on different clocks. Hyperliquid pays every hour, Binance every eight. A 0.004% hourly rate is three times a 0.01% eight-hour rate, yet most dashboards show it as smaller. They also ignore that four taker fills and two bid-ask crossings can take days of spread to pay back. Janus fixes both and shows its working.

## What it does

| Page | What you get |
|---|---|
| Trade | Deposit, request a withdrawal, claim test tokens from the program faucet. Real devnet transactions. |
| Portfolio | Your value, earnings, withdrawal queue with a live countdown, and activity, all read from the chain. |
| Analytics | Ranked hedged pairs with net APR, breakeven and risk checks for your size and holding period; per-venue funding table; the Solana spot leg; 30-day hedge risk with a safe leverage cap; vault history and the keeper's next move. |
| Ledger | Every harvest, deposit and withdrawal decoded from program events, linked to Solscan. |
| Governance | Admin, keeper, fees, caps, delays and insurance balances read live from the program. |
| Docs, Blog | How it works, methodology, program reference, keeper rules. |

## How CoinGecko API is used

All CoinGecko calls run on the server (`lib/server/coingecko.ts`), so the key never reaches the browser. Responses are cached at the edge for 60 seconds to 15 minutes.

| Endpoint | Used for |
|---|---|
| `GET /derivatives` | Funding rate, open interest, 24h volume, bid-ask spread and basis for every perpetual. The core input to every pair. |
| `GET /onchain/networks/solana/tokens/multi/{mints}?include=top_pools` | The deepest Solana pool for each asset and total on-chain liquidity: the spot leg of cash-and-carry pairs and its price impact. |
| `GET /onchain/networks/solana/pools/multi/{pools}` | Pool fees for the chosen spot pools. |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | 30 days of hourly prices for hedge volatility and the leverage cap on the short leg. |

The maths lives in `lib/funding.ts` and is covered by tests (`npm test`):

1. Funding arrives as percent per settlement. Each rate is divided by its venue's interval to get percent per hour, then annualised with 8,760 hours.
2. Perp vs perp: short the highest hourly rate, long the lowest, both above a $2M open-interest floor. Spot vs perp: short the best perp, hold the token on Solana via Jupiter.
3. Cost = taker fee on open and close for every leg + bid-ask on each perp + (spot legs) pool fee on both swaps + a constant-product price-impact upper bound.
4. Net APR = (gross hourly spread × hold − cost) ÷ hold × 8,760. Breakeven = cost ÷ gross hourly spread.
5. Risk checks block thin markets, pairs that cannot pay back costs within the hold and spot legs with over 1% impact, and warn on crowded size, wide spreads and large basis. Drift is excluded after its April 2026 exploit.

Every screen that shows CoinGecko data carries the attribution required by the CoinGecko attribution guide.

## How Solana is used

- **Anchor program `janus_vault`** (`janus-program/`): one vault per stablecoin with a share mint, vault and insurance token accounts owned by PDAs; deposits mint shares at `total_assets / supply`; withdrawals burn shares and unlock after a delay; `harvest_yield` is keeper-only and sends the insurance cut on-chain; a devnet faucet mints 10,000 test tokens per wallet every 6 hours.
- **Wallets**: Phantom, Solflare and any Wallet Standard wallet (Backpack) through the Solana wallet adapter. Users sign deposits, withdrawal requests, claims and faucet claims.
- **Keeper**: signs `harvest_yield` with a key that can do nothing else.
- **On-chain reads**: vault state, user positions (`getProgramAccounts` with memcmp filters on withdrawal requests) and a ledger decoded from Anchor events in transaction logs. No database.

## Devnet: what is real and what is simulated

- Real: CoinGecko market data, every transaction, every balance, the share price, the insurance cut, the ledger.
- Simulated: the hedge legs. On devnet the keeper does not open positions on venues. It computes what the best pair passing every check would have earned on 80% of vault assets since the last harvest, at live rates with costs spread over the hold, and settles that amount on-chain. The route and gross spread are written into each harvest event.

## Built during the hackathon (from 1 December 2026)

Janus existed before as an Arc vault, and the `janus_vault` Anchor program was deployed to devnet in October. Everything below is new work for this hackathon:

- The CoinGecko pricing engine: interval-normalised funding, perp-perp and spot-perp pairs, full round-trip costs, risk checks and tests (`lib/funding.ts`, `lib/server/coingecko.ts`, `tests/`).
- Solana spot-leg sizing and hedge-risk analysis from CoinGecko on-chain pool data.
- The keeper that picks pairs from that engine and settles on-chain (`lib/server/keeper.ts`, `/api/keeper/*`, the GitHub workflow).
- The rebuilt Solana frontend wired to the program: Trade, Portfolio, Analytics, Ledger and Governance read and write the chain directly, with no sample data.
- Server routes for market data, vault state and a ledger decoded from program events.

## Run it

Requires Node 20+.

```bash
cd janus-app
cp .env.example .env.local   # add COINGECKO_API_KEY; RPC optional
npm install
npm run dev                  # http://localhost:3000
npm test                     # funding maths
```

Keeper (needs the keeper keypair registered in the program config):

```bash
npm run keeper:once           # one cycle
npm run keeper -- --dry       # show what it would do, send nothing
npm run keeper                # loop every 30 minutes
```

End-to-end check against devnet with your own wallet (faucet, deposit, request, wait, claim):

```bash
SMOKE_KEYPAIR=~/.config/solana/id.json npm run smoke:devnet
```

## Deploy

1. Import the repo on Vercel with root directory `janus-app`.
2. Set `COINGECKO_API_KEY`, `COINGECKO_API_PLAN`, `NEXT_PUBLIC_RPC_URL` (and optionally `SOLANA_RPC_URL`), `KEEPER_SECRET_KEY` and `CRON_SECRET`.
3. Add repository secrets `JANUS_URL` and `CRON_SECRET` so `.github/workflows/keeper.yml` runs a keeper cycle every 30 minutes (Vercel Hobby crons run once a day).

## API

| Route | Returns |
|---|---|
| `GET /api/market?notional=25000&hold=168` | Normalised quotes, ranked pairs, spot legs, venues and assumptions |
| `GET /api/market/hedge?asset=SOL` | 30 days of hourly pool prices, volatility, max short-leg leverage |
| `GET /api/vault` | Config, vaults, trailing APY, TVL history |
| `GET /api/ledger?kind=YieldHarvested&user=<addr>` | Decoded program events |
| `GET /api/keeper/status` | Keeper key, balances, rules and a dry run of the next cycle |
| `POST /api/keeper/tick` | One keeper cycle (Bearer `CRON_SECRET`) |
| `GET /api/health` | Which integrations are configured |

## Moving to mainnet

The code is cluster-aware: set `NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta`, point the mints at Circle USDC and USDT, and the faucet disappears. Before real funds: venue adapters with trade-only keys (Pacifica, Hyperliquid first), USDC bridging for off-Solana venues, a Squads multisig with a timelock for admin and upgrade authority, an external audit and small caps raised in steps. See `SOLANA_BUILD_FRAMEWORK.md`.

## Repository

```
janus-app/       Next.js 16 app, API routes, keeper, tests
janus-program/   Anchor program, IDL, devnet setup script
.github/         Scheduled keeper workflow
```

Yield is variable, can be negative and is not guaranteed. Not financial advice.
