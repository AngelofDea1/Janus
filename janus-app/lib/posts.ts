import type { Block } from "./docs";
export interface Post { slug: string; title: string; date: string; excerpt: string; cover?: string; blocks: Block[] }

export const POSTS: Post[] = [
  {
    "slug": "what-it-takes-to-price-a-funding-trade-on-solana",
    "title": "Pricing a funding trade",
    "date": "December 18, 2026",
    "excerpt": "A screener shows you 8.76%. A cost model shows you the ten days it takes to earn it back. How Janus prices a funding trade.",
    "cover": "/blog/funding-trade/cover-hourglass-v3.jpg",
    "blocks": [
      {
        "p": "By Biafgi ([@heisastax](https://x.com/heisastax)), founder of Janus."
      },
      {
        "p": "A funding screener can tell you a trade pays 8.76% a year. What it won't tell you is that, at that rate, the trade needs almost ten days just to recover the cost of entering and exiting it."
      },
      {
        "p": "That gap is what Janus is built around."
      },
      {
        "p": "I'm Biafgi, and I'm building Janus, a vault designed to earn funding rates on Solana. The original idea was straightforward: find differences in funding rates across markets, take the other side of those differences and collect the payments."
      },
      {
        "p": "But finding a high funding rate and building a system that can actually capture it profitably are two very different problems."
      },
      {
        "p": "This article is about the engineering behind that difference: how Janus evaluates a trade, where its market data comes from, how the system has evolved, what broke along the way and what the current version still can't prove."
      },
      {
        "h": "What the first version got wrong"
      },
      {
        "p": "Janus started on Arc as an ERC-4626 vault with a Node.js keeper handling the strategy."
      },
      {
        "p": "Every 60 seconds, the keeper pulled funding rates from Binance, Bybit, KuCoin, MEXC and Hyperliquid. The basic idea was to find two markets where one side paid a higher funding rate than the other, then open positions to capture the difference."
      },
      {
        "p": "If one venue paid 0.05% more than another, the system wanted to take that trade. It projected annual returns by multiplying the rate difference by three payments per day and 365 days."
      },
      {
        "p": "The problem was that the calculation looked much better on paper than it did in a real trade."
      },
      {
        "p": "Three things were missing:"
      },
      {
        "ul": [
          "**Trading costs.** Fees, spreads and slippage weren't included, so the projected return didn't account for what it cost to enter and exit the positions.",
          "**Different funding schedules.** The system assumed most exchanges paid funding every eight hours, with Hyperliquid as an exception. Funding intervals vary, so comparing the raw rates without normalising them produced misleading results.",
          "**Too much infrastructure for the wrong question.** Five scrapers and a subgraph were pulling data, but none of that plumbing answered the most important question: after all the costs, is this trade actually worth taking?"
        ]
      },
      {
        "p": "I had built a system that could find funding differences. I hadn't built one that could properly price the trade."
      },
      {
        "h": "Funding rates, and what a trade really costs"
      },
      {
        "p": "A perpetual future, usually called a perp, is a contract that lets traders take long or short positions without an expiry date."
      },
      {
        "p": "Because a perp can trade above or below the underlying asset's spot price, exchanges use funding payments to help keep the two prices aligned. At scheduled intervals, one side pays the other. When funding is positive, longs generally pay shorts. When it's negative, shorts pay longs."
      },
      {
        "p": "The strategy Janus is designed around is to hold the underlying token while shorting a perp of roughly the same size. The spot position gains or loses value as the token moves, while the short perp moves in the opposite direction. Ideally, most of the directional exposure cancels out, leaving the funding payments as the main source of return."
      },
      {"p": "Janus also prices a second shape: short the perp on the venue paying the most funding and go long the same perp on the venue paying the least. The costs there are taker fees on four fills and the spread on both legs. Both shapes are ranked on the same net figure, and the keeper takes the best one that passes every check."},
      {
        "p": "But it isn't a perfect hedge. The spot and perp prices can move apart, the short can be liquidated if it becomes under-collateralised, and funding can change direction while the position is open."
      },
      {
        "p": "There's also the cost of putting the trade on."
      },
      {
        "p": "Take a $10,000 position using a Pacifica funding rate of 0.001% per hour. At that rate, the short receives $0.10 every hour, or approximately $876 over a year if the rate remains unchanged."
      },
      {
        "p": "Now account for the cost of entering and exiting:"
      },
      {
        "head": [
          "Cost or return",
          "$10,000 position"
        ],
        "right": [
          1
        ],
        "table": [
          [
            "Funding at 0.001% per hour",
            "$0.10/hour, about $876/year"
          ],
          [
            "Perp fees, opening and closing at 0.04% each",
            "$8"
          ],
          [
            "Spot pool fees, buying and selling at 0.05% each",
            "$10"
          ],
          [
            "Perp bid-ask spread, 0.05% across the round trip",
            "$5"
          ],
          [
            "**Total estimated cost**",
            "**$23**"
          ],
          [
            "**Break-even time at the stated funding rate**",
            "**230 hours, almost 10 days**"
          ]
        ]
      },
      {
        "p": "The spread is the difference between the best available buy and sell prices on the order book. A trade crosses that spread when entering and again when exiting, so the 0.05% figure here represents the estimated round-trip spread cost."
      },
      {
        "p": "The pool fee is separate because the spot hedge is executed through a DEX pool rather than the perp order book. This example also excludes price impact, which Janus estimates separately when evaluating the spot hedge."
      },
      {
        "p": "These are example costs based on the stated fee and spread assumptions, not fixed costs for every market or trade. Actual costs depend on the venue, liquidity, position size and execution."
      },
      {
        "p": "The important part is what happens when you put the numbers together."
      },
      {
        "p": "At $0.10 per hour, it takes 230 hours to recover $23 in costs. That's almost ten days before the trade starts generating a net return."
      },
      {
        "p": "If funding drops or reverses before then, the trade may never reach break-even."
      },
      {
        "p": "A screener can show you the 8.76%. It takes a proper cost model to show you the ten days."
      },
      {
        "img": "/blog/funding-trade/break-even-chart.jpg",
        "alt": "A $10,000 position earning $0.10 an hour against $23 of costs, breaking even at about day 9.6",
        "w": 1800,
        "h2": 1125
      },
      {
        "h": "The data layer"
      },
      {
        "p": "When I rebuilt Janus on Solana in December, I made one decision early: no centralised exchanges for execution."
      },
      {
        "p": "The new version would focus on perp exchanges operating on Solana, such as Pacifica and Phoenix, with spot liquidity coming from Solana DEXes. That meant both sides of the strategy could live on the same chain."
      },
      {
        "p": "The next problem was market data."
      },
      {
        "p": "Instead of maintaining five separate scrapers, I moved the data layer to the CoinGecko API. It gave Janus a more consistent way to access the markets and pools it needed to evaluate."
      },
      {
        "p": "The API is used for three main things:"
      },
      {
        "ul": [
          "**Perpetual markets:** funding rates, open interest, spreads, basis and trading volume for the live markets CoinGecko tracks on each supported exchange.",
          "**Spot pools:** the top pools for each token across the Solana DEXes CoinGecko indexes, including liquidity, fee tiers and hourly prices.",
          "**Token information:** names, logos, prices and Solana mint addresses."
        ]
      },
      {
        "p": "If you're wiring up something similar, these are the calls behind that list:"
      },
      {
        "code": "GET /derivatives/exchanges/list                          every derivatives venue CoinGecko tracks\nGET /derivatives/exchanges/{id}?include_tickers=unexpired one venue's live perps: funding, OI, spread, basis\nGET /coins/list?include_platform=true                    the Solana mint for each token\nGET /onchain/networks/solana/tokens/{mint}/pools         a token's pools, to find the deepest USDC or USDT pool\nGET /onchain/networks/solana/pools/multi/{addresses}     pool fees the first call left out, 30 pools per request\nGET /onchain/networks/solana/pools/{pool}/ohlcv/hour     hourly prices for a pool\nGET /onchain/networks/solana/dexes                       the Solana DEXes CoinGecko indexes\nGET /coins/markets?symbols=...                           names, logos and prices, 50 tokens per request"
      },
      {"p": "From each venue's tickers, Janus reads four fields: `funding_rate`, `open_interest_usd`, `bid_ask_spread` and `index_basis_percentage`. It skips anything that isn't a perpetual, has expired or has no funding rate. When a pool's fee is missing from both pool calls, Janus assumes 0.25% rather than zero."},
      {
        "p": "Batching and caching keep this inside the rate limit. Venue tickers are cached for 30 seconds, because funding moves. A token's pools are cached for 10 minutes. Pool fees, token details and the venue list change slowly, so they're cached for an hour or a day. Missing pool fees are fetched 30 pools at a time and token details 50 at a time. On a free or low-tier plan, the difference between one request per pool and one per thirty is the difference between staying under the rate limit and not."
      },
      {
        "p": "CoinGecko is the data provider, not the execution layer. It doesn't place trades or guarantee that a quoted price or liquidity level will still be available when the keeper acts."
      },
      {
        "p": "Its job is to give Janus the information needed to decide which trades are worth considering."
      },
      {
        "p": "Moving from five scrapers to one provider also meant dealing with fewer data formats and fewer separate systems that could break. More importantly, it made a broader market scan possible."
      },
      {
        "p": "Rather than checking a handful of hardcoded pairs, Janus scans the Solana perp markets available through its supported data sources, matches each market to its deepest eligible USDC or USDT spot pool, and estimates the cost of entering and exiting the hedge."
      },
      {
        "p": "That gives the keeper a much larger set of potential trades to evaluate."
      },
      {
        "img": "/blog/funding-trade/market-monitor-live.jpg",
        "alt": "The Janus market monitor listing Solana perp markets with funding, open interest and net return after costs",
        "w": 1800,
        "h2": 1125
      },
      {
        "p": "The rest of the stack is relatively straightforward:"
      },
      {
        "head": [
          "Component",
          "What it does"
        ],
        "table": [
          [
            "CoinGecko API",
            "Market, pool and token data"
          ],
          [
            "Anchor program",
            "Vaults, receipt tokens, two-minute withdrawals, harvests and insurance cut"
          ],
          [
            "Pacifica testnet",
            "Perp positions, placed with an API agent key"
          ],
          [
            "Next.js on Vercel",
            "Application and API, with sensitive keys kept server-side"
          ],
          [
            "Wallet Standard",
            "Wallet connections for Phantom, Solflare and Backpack"
          ],
          [
            "Metaplex",
            "Token names and logos displayed in wallets"
          ]
        ]
      },
      {
        "p": "Choosing what not to support was just as important."
      },
      {
        "p": "**Drift** is excluded following the April 1, 2026 incident in which attackers took control of administrative powers and drained approximately $280 million. **Jupiter Perps** is also excluded from the funding strategy because its main markets use a borrow-fee model rather than the funding-payment model Janus is designed to capture."
      },
      {
        "p": "**GMTrade and BULK** remain watch-only until I can verify their funding intervals and fee structures properly. A market showing an attractive rate isn't enough reason to include it in the strategy."
      },
      {
        "h": "Turning a rate into a decision"
      },
      {
        "p": "Once the data is available, Janus needs to turn it into a number the keeper can actually use."
      },
      {
        "p": "The first step is normalising funding rates. Exchanges don't necessarily settle funding on the same schedule, so comparing their raw rates directly can produce the wrong result."
      },
      {
        "p": "The calculation converts each rate into an hourly figure before estimating what the position could earn over a planned holding period."
      },
      {
        "p": "Here's the core calculation:"
      },
      {
        "code": "const grossHourlyPct = ratePct / venue.intervalH;\nconst netPeriodPct   = grossHourlyPct * holdHours - costPct;\nconst netAprPct      = (netPeriodPct / holdHours) * 8760;\nconst breakevenHours = costPct / grossHourlyPct;"
      },
      {
        "p": "Every value in this calculation is expressed as a percentage of the position size, not as a dollar amount."
      },
      {
        "p": "`ratePct` is the funding rate per payment. For example, `0.001` represents 0.001%, not 0.1%. `intervalH` is the number of hours between funding payments, based on the exchange's documented schedule."
      },
      {
        "p": "Dividing the funding rate by the interval gives us an hourly rate. That makes it possible to compare markets with different payment schedules using the same time unit."
      },
      {
        "p": "The keeper then applies a series of checks before considering a trade:"
      },
      {
        "ul": [
          "The perp market must have at least $100,000 in open interest.",
          "The estimated holding period must be long enough to recover the trading costs within the planned 14-day hold.",
          "The spot hedge must not move the pool price by more than 1% based on the estimated trade size.",
          "If an exchange doesn't report its spread, Janus assumes 0.05% rather than treating the missing value as zero."
        ]
      },
      {
        "p": "A trade has to pass every check and still offer at least 2% annualised return after estimated costs before the keeper will consider executing it."
      },
      {
        "p": "The goal isn't to find the highest funding rate on the screen. It's to find a rate that remains attractive after the system accounts for the cost and practical constraints of taking the position."
      },
      {
        "img": "/blog/funding-trade/position-calculator-framed.jpg",
        "alt": "The Janus position calculator showing gross funding, every cost and the net return for a pair",
        "w": 1800,
        "h2": 1125
      },
      {
        "h": "What broke"
      },
      {
        "p": "The first Solana keeper went live on December 7. Most of the next ten days were spent fixing things I hadn't accounted for."
      },
      {
        "p": "Some of the problems were straightforward bugs. Others exposed assumptions that could have led the system to take trades it shouldn't."
      },
      {
        "p": "**The funding interval bug nearly came back.** I'd already learned on Arc that treating every exchange as if it paid funding every eight hours was wrong. During the Solana rebuild, I nearly repeated the mistake. I had to make hourly normalisation a core part of the calculation rather than an assumption buried in the strategy."
      },
      {
        "p": "**The same token had different symbols across exchanges.** Market data isn't always consistent. One exchange might use a different symbol format from another for the same underlying asset. Without normalisation, matching perp markets to spot pools becomes unreliable."
      },
      {
        "p": "**Some of the best rates had almost no depth.** On December 18, KLAC on Phoenix showed an annualised funding rate of 131.4%, with only about $32,000 in open interest. A rate like that can't support a position of any real size, which is why every perp leg now needs at least $100,000 in open interest."
      },
      {
        "p": "**Unverified venues sometimes showed better rates.** There were cases where unsupported or unverified venues displayed more attractive rates than the markets Janus trusted. Instead of letting those figures influence execution, Janus now prices the best route it trusts and displays the other opportunities separately."
      },
      {
        "p": "**New deposits could receive credit for time before they arrived.** I found a problem with how earnings were calculated when a vault was emptied and later refilled. The next harvest could include time from before the new deposit existed, effectively crediting the new funds for a period when they weren't in the vault. Earnings now restart when a deposit is made into an empty vault. I also added a test to cover that case."
      },
      {
        "p": "**Devnet changed its program formats.** Program upgrades started failing because the deployment process no longer matched the newer format. I had to rebuild for the updated format and write an upload script that sends the program in chunks and retries anything that doesn't arrive successfully."
      },
      {
        "p": "None of these fixes makes for an exciting feature announcement, but they matter. A strategy is only as reliable as the assumptions and infrastructure underneath it."
      },
      {
        "h": "Reading everything from the chain"
      },
      {
        "p": "Janus doesn't use a traditional database."
      },
      {
        "p": "Vault balances are read from token accounts, pending withdrawals come from program accounts, and the history of deposits, withdrawals and harvests comes from events written by the program."
      },
      {
        "p": "That means the application doesn't need to maintain a separate copy of financial state that could drift away from what's actually onchain. Anyone can inspect the underlying accounts and events to check the numbers."
      },
      {"p": "Here's where each number on the site comes from:"},
      {"ul": ["**Vault totals.** Total assets, pending withdrawals, harvest count and the time of the last harvest live in the vault account. The app decodes it with the program's IDL. Share supply comes from the receipt token's mint, so the share price is simply total assets divided by supply.", "**Pending withdrawals.** Each withdrawal request is its own program account. To find one wallet's requests, the app asks for the program's accounts filtered by the vault and user fields at their fixed byte offsets, so it's one call instead of a scan.", "**Balances.** A wallet's USDC, USDT and receipt token balances are read from its token accounts.", "**History.** Every deposit, withdrawal request, claim and harvest emits an Anchor event. The ledger lists the program's recent transaction signatures, fetches each transaction and decodes the events from its logs.", "**A wallet's own history.** This is read from the signatures on that wallet's receipt token account, so the cost basis stays correct however old the deposit is."]},
      {"code": "// simplified from the ledger\nconst sigs = await conn.getSignaturesForAddress(PROGRAM_ID, { until: newestSeen });\nconst tx = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0 });\nconst events = new EventParser(PROGRAM_ID, new BorshCoder(IDL)).parseLogs(tx.meta.logMessages);"},
      {"p": "The first version of the ledger re-read the last few hundred transactions on every refresh. On a paid RPC plan, that used up the plan's credits in under a day."},
      {"p": "The fix came from one property of the chain: a confirmed transaction never changes. Each transaction is now read once and kept in memory. A refresh asks only for signatures newer than the newest one already read, so it costs one call plus one per new transaction. If the RPC throttles part of a batch, the whole batch is retried rather than saved with a gap. When the main RPC rate-limits, server reads fall back to the public devnet endpoint."},
      {"p": "The trade-off is reach. The ledger keeps the most recent 300 program transactions, and rebuilding older history costs more RPC calls. An indexer would remove that limit. For a vault on devnet, reading the chain directly keeps one source of truth that anyone can check."},
      {
        "img": "/blog/funding-trade/ledger-framed.jpg",
        "alt": "The Janus ledger listing deposits, withdrawals and harvests read from program events on Solana devnet",
        "w": 1800,
        "h2": 1125
      },
      {"h": "A program that checks the keeper"},
      {
        "p": "There was still one important trust problem."
      },
      {
        "p": "The keeper calculates how much each harvest should pay. Until December 17, the Anchor program only checked that the keeper had signed the transaction, the vault wasn't paused and the amount was greater than zero."
      },
      {
        "p": "In other words, the server could calculate a harvest amount and the program would accept it without checking whether that amount was reasonable relative to the vault's assets."
      },
      {
        "p": "I'd run into a similar design problem while building [OpenHouse](https://openhouse-ten.vercel.app), a provably fair casino on Solana. There, the program verifies the result reported by the server instead of simply trusting it."
      },
      {
        "p": "I wanted to apply the same principle to Janus: the server can do the work, but the program should enforce limits on what the server is allowed to claim."
      },
      {
        "p": "As of December 17, the program rejects any harvest that exceeds a 50% annualised rate against the vault's onchain assets over the time since the previous harvest, counting at most seven days."
      },
      {"p": "The 50% doesn't come from a risk model. It's a ceiling set far above anything the strategy should earn, about twice the 25% estimate the vault was set up with, so it only catches a keeper that's broken or lying. On December 17, real harvests came to about a quarter of it."},
      {
        "p": "An empty vault cannot receive a harvest, and every successful harvest resets the clock. That prevents the keeper from stacking multiple periods together to claim an excessive payment."
      },
      {
        "p": "This is an important improvement, but it's worth being precise about what it does and doesn't guarantee."
      },
      {
        "p": "The cap limits how much the keeper can credit to the vault. It does not independently verify that the strategy earned that amount. It also doesn't protect the vault from trading losses, liquidations, bad execution or an exchange becoming unavailable."
      },
      {
        "p": "It's a constraint on what the keeper can do, not proof that the keeper's calculations are correct."
      },
      {
        "h": "Where it stands"
      },
      {
        "p": "As of December 17, the Janus Solana devnet system had the following activity:"
      },
      {
        "head": [
          "Metric",
          "Devnet result"
        ],
        "right": [
          1
        ],
        "table": [
          [
            "Tokens scanned",
            "174"
          ],
          [
            "Perp markets priced",
            "300"
          ],
          [
            "Open interest tracked",
            "About $244M"
          ],
          [
            "Solana DEXes scanned",
            "40"
          ],
          [
            "Harvests recorded onchain",
            "788"
          ],
          [
            "jUSDC value",
            "About 1.0016, from 1.0000"
          ]
        ]
      },
      {
        "p": "These numbers show that the data pipeline, vault and transaction flow are working together. But they need some context."
      },
      {"p": "The market data is real and comes from live mainnet venues, and every deposit, withdrawal and harvest is a real devnet transaction. One leg of each trade is real too: when the keeper's pick has a Pacifica leg, the keeper holds it as a position on Pacifica testnet, funded separately from the vault."},
      {"p": "The other leg is paper-traded, whether it's spot (Solana devnet pools have no liquidity) or a perp on a second venue. The keeper estimates what the pair would have earned on 80% of the vault's assets and pays that estimate in test tokens."},
      {"p": "So while the system has processed hundreds of harvests, those harvests should not be mistaken for realised trading profits."},
      {"p": "The current version demonstrates that the components can work together. It doesn't demonstrate that Janus can consistently make money."},
      {"h": "What mainnet needs"},
      {"p": "Janus can't move to mainnet by changing an RPC URL. The pricing already runs on live mainnet data, but the vault and keeper were built for a test network. These are the gaps, from the program up:"},
      {"ul": ["**Capital has to reach the trade.** Today deposits stay in the vault's token account, and the keeper pays each harvest in from its own wallet. On mainnet the program needs an instruction that sends at most 80% of assets to approved trading accounts and keeps the rest for withdrawals.", "**Losses have to be recorded.** `harvest_yield` rejects any amount that isn't above zero, so the share price can only rise. Funding turns negative and trades lose money, so the program needs a bounded way to report a loss.", "**Harvests have to use realised PnL.** Actual fills, fees and funding payments from each venue's account history replace the estimate the keeper uses now.", "**Both legs have to execute.** Janus has an execution client for Pacifica only. The second leg needs one too: a Jupiter swap for spot, or an order on the other perp venue.", "**Positions need watching.** The keeper closes a leg when its pick changes, but it doesn't yet monitor margin or liquidation risk on the venue.", "**Withdrawals have to match unwind time.** The two-minute delay is a devnet setting. On mainnet it has to be long enough to close part of a hedge.", "**Devnet shortcuts have to go, and the program needs an audit.** The faucet and test-token instructions exist only for devnet."]},
      {"p": "One limit stays even after all of that. Once money sits on an exchange account, the program can't see it. Onchain limits can bound what the keeper reports, but they can't verify it, so depositors would be trusting the keeper and the venue for that part of the cycle."},
      {"p": "The first mainnet test should be one route, run with my own capital before any deposits: SOL bought through Jupiter against a short SOL perp on Pacifica, with every fill, fee and funding payment compared with what Janus predicted."},
      {"p": "I'd rather prove that one trade works from entry to exit than expand the strategy before the execution model is ready."},
      {
        "h": "If you're building something similar"
      },
      {
        "p": "There are a few lessons from this process that I would carry into another project."
      },
      {
        "ol": [
          "**Convert every funding rate to an hourly rate before comparing markets.** Different exchanges use different payment schedules, and comparing raw rates can make one market look more attractive than it really is.",
          "**Estimate the spread even when the exchange doesn't report one.** Missing data shouldn't be treated as zero cost. A conservative assumption is better than pretending execution is free.",
          "**Use open interest as a filter, not just the funding rate.** An attractive rate doesn't mean there's enough liquidity or market depth to support the position you want to take.",
          "**Avoid storing information that the chain can already provide.** Reading balances and transaction history from onchain accounts and events removes another layer of state that can become inconsistent.",
          "**Put limits on what your keeper can claim, onchain.** You may still need an offchain service to calculate and execute a strategy, but the program shouldn't blindly accept whatever that service reports."
        ]
      },
      {
        "p": "I'm still working through the hardest part of Janus: proving that the strategy can capture funding after real execution costs, across both sides of the hedge."
      },
      {
        "p": "One trade that provably made money will be worth more than any APR I could put on a landing page."
      },
      {
        "note": "[Janus](https://janushq.xyz) · [Docs](https://janushq.xyz/docs) · [GitHub](https://github.com/AngelofDea1/Janus) · [@janusprotocol_](https://x.com/janusprotocol_). Market data provided by CoinGecko. Janus is currently on devnet, has not been audited and is not financial advice. Sources: [Drift incident](https://www.theblock.co/post/396361) · [Jupiter Perps fees](https://docs.jup.ag/user-docs/trade/perps/fees) · [Pacifica funding rates](https://pacifica.gitbook.io/docs/trading-on-pacifica/funding-rates)"
      }
    ]
  },
  {
    slug: "a-one-hour-rate-is-not-an-eight-hour-rate",
    title: "Hourly vs 8-hour funding",
    date: "December 2026",
    excerpt: "The most common mistake in funding arbitrage dashboards, and how Janus avoids it.",
    cover: "/blog/one-hour-rate-cover-v3.jpg",
    blocks: [
      { p: "Open most funding-rate screeners and you will see venues that settle every hour listed next to venues that settle every eight hours, as if the numbers meant the same thing. They do not. A rate of 0.01% means 0.01% per settlement, so an hourly venue pays it eight times as often. Pacifica and Phoenix, the Solana perp DEXes Janus trades, both settle hourly." },
      { h: "Why it matters" },
      { p: "Compare the raw numbers and a 0.004% hourly rate looks smaller than a 0.01% eight-hour rate. Per hour it is more than three times larger. A strategy that shorts the wrong side of that comparison pays funding on both legs and calls it an opportunity." },
      { h: "What Janus does" },
      { ol: ["Read every perpetual on Solana perp DEXes from the CoinGecko derivatives feed.", "Divide each rate by its venue's settlement interval to get percent per hour.", "Compare, then annualise with 8,760 hours.", "Subtract a full round trip of costs before ranking anything."] },
      { p: "The Methodology docs list each venue's settlement interval and fee, so you can check the conversion yourself." },
      { h: "Costs decide everything" },
      { p: "A 15% APR funding rate sounds large until you price the round trip: two perp fills at 0.04% on Pacifica, two Solana pool swaps and the bid-ask. That is around 0.2% before price impact, which takes almost five days of a 15% rate to earn back. Janus shows that breakeven for every pair and blocks any pair that cannot pay for itself inside the holding period." },
    ],
  },
  {
    slug: "how-to-partake-in-janus-testnet",
    title: "Try Janus on Solana devnet",
    date: "December 2026",
    excerpt: "From an empty wallet to a claimed withdrawal in about five minutes.",
    cover: "/blog/solana-devnet-cover-v3.jpg",
    blocks: [
      { p: "Janus is live on Solana devnet. Every step below is a real transaction on devnet with free test tokens. Nothing here uses real money." },
      { h: "Step 1: Set up your wallet" },
      { ol: ["Install Phantom, Solflare or Backpack.", "Switch it to devnet (in Phantom: Settings, Developer settings, Testnet mode).", "Get devnet SOL for fees from faucet.solana.com."] },
      { h: "Step 2: Claim test USDC" },
      { p: "Open Trade and connect. Pick USDC or USDT, then press Claim: the vault program mints 10,000 test tokens, once every 6 hours for each." },
      { h: "Step 3: Deposit" },
      { p: "Enter an amount, press Deposit and approve. You receive jUSDC at the current price. The toast links to the transaction on Solscan." },
      { h: "Step 4: Watch it earn" },
      { p: "The keeper checks every 30 minutes and harvests when a pair on a Solana perp DEX clears every check. Each harvest raises the jUSDC price and shows up on the Ledger with the pair it priced." },
      { h: "Step 5: Withdraw" },
      { p: "On the Withdraw tab, request a withdrawal. On devnet the delay is 2 minutes. When the countdown in Portfolio finishes, press Claim." },
      { note: "On devnet the perp leg is a real position on Pacifica testnet and the PnL settled on-chain is priced from live CoinGecko data. The spot leg is paper-traded because Solana DEX pools have no devnet liquidity. Test tokens have no value." },
    ],
  },
  {
    slug: "where-janus-started-arc-testnet",
    title: "Where Janus started",
    date: "June 2026",
    excerpt: "Janus first went live on Circle's Arc testnet. Here is what that version looked like and why we moved to Solana.",
    cover: "/blog/arc/cover-framed.jpg",
    blocks: [
      { note: "This post is kept for the record. The Arc version of Janus is retired. Janus now runs on Solana devnet." },
      { p: "Janus went live for the first time in June 2026 on Arc, Circle's testnet for stablecoin finance. The vaults were ERC-4626 contracts that took testnet USDC and EURC and issued jUSDC and jEURC. Anyone with MetaMask or Rabby could add the network, claim test stablecoins from Circle's faucet and deposit." },
      { h: "Step 1: Add the Arc testnet" },
      { p: "Pressing Deposit on the old app asked the wallet to add Arc Testnet (RPC rpc.testnet.arc.network, chain ID 5042002) and switch to it." },
      { img: "/blog/arc/step1-add-network.jpg", alt: "MetaMask asking to add the Arc Testnet network from the Janus Trade page", w: 1720, h2: 1272, caption: "The Arc version of Janus asking MetaMask to add Arc Testnet." },
      { h: "Step 2: Claim test USDC" },
      { p: "Test USDC came from Circle's public faucet. Paste an address, pick Arc Testnet, and Circle sends 20 USDC." },
      { img: "/blog/arc/step2-faucet.jpg", alt: "Circle testnet faucet with USDC selected and Arc Testnet as the network", w: 1722, h2: 1281, caption: "Circle's faucet, sending test USDC on Arc." },
      { h: "Step 3: Deposit" },
      { p: "A deposit was two wallet prompts on an EVM chain: approve the USDC spend, then deposit into the vault contract." },
      { img: "/blog/arc/step3-deposit.jpg", alt: "MetaMask transaction request for a 19 USDC deposit into the Janus vault on Arc Testnet", w: 1748, h2: 1279, caption: "Depositing 19 test USDC into the Arc vault." },
      { h: "Why we moved to Solana" },
      { ul: [
        "Both legs belong on the same chain as the vault. The first keeper compared funding on centralised exchanges, which meant moving funds off-chain to trade. On Solana the perp leg is on Solana perp DEXes such as Pacifica and Phoenix, and the spot leg comes from Solana DEX pools.",
        "The numbers had to be checkable. The Solana version prices every pair from CoinGecko's derivatives and on-chain pool data, net of every cost, and shows the working on Analytics.",
        "Settlement is fast and cheap enough to harvest often, and every harvest is a program event anyone can read on the Ledger.",
      ] },
      { p: "The Solana program, janus_vault, keeps the same idea: a stablecoin vault, a timelocked exit, a keeper that can only harvest and an insurance cut on every harvest. If you used the Arc version, start with How to try Janus on Solana devnet." },
    ],
  },
];
export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);
