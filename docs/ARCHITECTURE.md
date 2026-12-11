# Architecture

Janus has three parts: a Solana program that holds deposits, a Next.js app that reads and writes it, and a keeper that prices hedged pairs from CoinGecko data and settles the result on-chain.

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages<br/>Trade, Portfolio, Analytics,<br/>Ledger, Governance]
    W[Wallet<br/>Phantom, Solflare, Backpack]
  end
  subgraph Server["Next.js server (Vercel)"]
    API[/api/market, /api/vault,<br/>/api/ledger, /api/logos/]
    K[Keeper<br/>/api/keeper/tick]
    E[lib/funding.ts<br/>normalise, cost, risk-check]
  end
  CG[(CoinGecko API<br/>derivatives, coins,<br/>on-chain pools)]
  P[[janus_vault program<br/>Solana devnet]]
  GH[GitHub Action<br/>every 30 min]
  PAC[(Pacifica testnet<br/>perp leg)]

  UI -- read --> API
  UI -- sign deposit / withdraw / claim / faucet --> W --> P
  API --> E
  API -- server-side key --> CG
  API -- account reads, event logs --> P
  GH -- Bearer CRON_SECRET --> K
  K --> E
  K -- harvest_yield --> P
  K -- market orders, agent key --> PAC
```

## Data flow

1. **Venues.** `/derivatives/exchanges/list` gives CoinGecko's id for each Solana perp DEX (Pacifica, Phoenix, GMTrade, BULK). `/derivatives/exchanges/{id}?include_tickers=unexpired` returns every market on each, with funding, open interest, bid-ask and basis.
2. **Normalise.** `toQuotes` in `lib/funding.ts` converts each rate to percent per hour using the venue's settlement interval, scales 1000x contracts, drops stale and dated markets, and keeps the deepest market per venue and token.
3. **Tokens.** `/coins/markets` supplies names, logos and prices. `/coins/list?include_platform=true` supplies each token's Solana mint. Tokenized stocks resolve to their xStock on Solana.
4. **Spot leg.** `/onchain/networks/solana/tokens/{mint}/pools` returns pools across every Solana DEX CoinGecko indexes. Janus takes the deepest USDC or USDT pool and the three deepest for liquidity.
5. **Pairs.** `spotPerp` and `perpPerp` price every pair net of a full round trip and attach risk flags. `rankOpportunities` puts pairs the keeper can trade first.
6. **Hedge.** `lib/server/hedge.ts` takes the passing pairs in the keeper's order and holds the Pacifica leg of the first one whose Pacifica order book can fill the size, as a real position on Pacifica testnet. It is sized to 80% of vault TVL (capped) and opened, closed and resized with market orders signed by an API agent key (`lib/server/pacifica.ts`). Skipped pairs and the reason are returned with the status.
7. **Settle.** The keeper takes the best pair on verified venues, computes what it earned on deployed capital since the last harvest, and calls `harvest_yield`.
8. **Read back.** `/api/vault` reads the `Config` and `Vault` accounts. `/api/ledger` decodes Anchor events from the program's transaction logs. No database.

## Caching

| Data | Where | TTL |
|---|---|---|
| Exchange tickers | server memory | 30 s |
| Coin metadata | server memory | 10 min |
| Solana pools | server memory | 10 min |
| Coin platform map | server memory | 24 h |
| API responses | Vercel edge (`s-maxage`) | 15 s to 15 min |
| Program events | server memory | 20 to 60 s |

Requests in flight are shared, so a burst of visitors makes one upstream call.

## Code map

```
janus-app/
  app/                  pages and API routes
  components/           UI (TokenLogo, OpportunityDialog, kit)
  lib/funding.ts        all pricing maths (pure, tested)
  lib/vault.ts          program client: PDAs, reads, instructions, events, errors
  lib/server/           CoinGecko client, market snapshot, chain reads, keeper, Pacifica client and hedge
  scripts/              keeper runner, devnet smoke test, seeding, Pacifica check, Circle USDC vault setup
  tests/                pricing maths and Pacifica signing tests
janus-program/
  programs/janus-vault  Anchor program
  scripts/              devnet setup
  tests/                local-validator test
```
