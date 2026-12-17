export type Block = { h: string } | { p: string } | { ul: string[] } | { ol: string[] } | { note: string } | { code: string }
  | { img: string; alt: string; w: number; h2: number; caption?: string }
  | { table: string[][]; head: string[]; right?: number[] };
export interface Doc { slug: string; title: string; blurb: string; read: string; blocks: Block[] }

export const DOCS: Doc[] = [
  {
    slug: "overview", title: "Overview", blurb: "What Janus is, who it is for and where the yield comes from.", read: "3 min",
    blocks: [
      { h: "What is Janus?" },
      { p: "Janus is a stablecoin vault on Solana that earns funding from perpetual futures without taking a view on price. You deposit USDC or USDT and receive jUSDC or jUSDT. A keeper finds hedged pairs on Solana where the funding beats every cost, and books the profit into the vault." },
      { h: "Where the yield comes from" },
      { p: "Perpetual futures pay funding between longs and shorts to keep the perp near the spot price. When longs are crowded, shorts get paid. Janus takes the side of a Solana perp that funding pays, on a venue such as Pacifica or Phoenix, and holds the opposite exposure at the same size: the token itself from Solana DEX pools, or a long perp on another Solana perp DEX. The two legs cancel out on price, and the funding is the profit." },
      { h: "What makes Janus different" },
      { ul: [
        "Both legs stay on Solana: perps on Solana perp DEXes, spot from Raydium, Orca and Meteora pools. No centralised exchanges.",
        "Every token listed on those perp DEXes is scanned, and every rate is converted to the same hourly unit before anything is compared.",
        "Every pair is priced net of a full round trip: perp taker fees, bid-ask, Solana pool fees and price impact. Risk checks block thin markets and pairs that cannot earn back their costs.",
        "Deposits, exits, harvests and the insurance cut are all enforced by a Solana program and visible on the Ledger.",
      ] },
      { h: "From Arc to Solana" },
      { p: "Janus first launched in June 2026 on Circle's Arc testnet, with ERC-4626 vaults for test USDC and EURC and a keeper that compared funding on centralised exchanges. In December 2026 Janus moved to Solana: a new Anchor program, both trade legs on Solana DEXes, and every pair priced from CoinGecko data. The Arc version is retired; the blog keeps a record of it." },
      { h: "Status" },
      { p: "Janus is live on Solana devnet with test stablecoins. On devnet the keeper prices hedged pairs from live CoinGecko data and settles the PnL those pairs would have earned on-chain. Venue execution with real funds comes with mainnet, after an audit." },
      { h: "Risks" },
      { p: "Yield is variable and can be negative. Hedge legs can be liquidated in a sharp move, venues can halt, and smart contracts carry risk until audited. Only deposit what you can afford to lose." },
    ],
  },
  {
    slug: "user-guide", title: "User guide", blurb: "Wallet, test tokens, deposit, track and withdraw.", read: "3 min",
    blocks: [
      { h: "1. Set up a wallet" },
      { ol: ["Install Phantom, Solflare or Backpack.", "Switch the wallet to Solana devnet (in Phantom: Settings, Developer settings, Testnet mode).", "Get a little devnet SOL for fees from faucet.solana.com."] },
      { h: "2. Get test stablecoins" },
      { ol: ["Open Trade and connect your wallet.", "Pick USDC or USDT.", "Press Claim: the vault program mints 10,000 test tokens of the one you picked, once every 6 hours for each."] },
      { h: "3. Deposit" },
      { ol: ["On the Deposit tab enter an amount or press Max.", "Check how much jUSDC you will receive at the current price.", "Press Deposit and approve in your wallet. Solana confirms in a few seconds and the toast links to the transaction."] },
      { h: "4. Track" },
      { ul: ["Portfolio shows your value, what you have earned and your activity, all read from the chain.", "The jUSDC price rises each time the keeper harvests. Your jUSDC amount stays the same.", "Analytics shows the pairs the keeper is choosing between and why."] },
      { h: "5. Withdraw" },
      { ol: ["On Trade, open Withdraw and enter the jUSDC to redeem.", "Press Request withdrawal. Your jUSDC is burned and the stablecoin amount is fixed at that moment.", "When the countdown in Portfolio reaches zero, press Claim."] },
      { note: "On devnet the withdrawal delay is 2 minutes so the whole flow can be tried in one sitting. Mainnet uses a longer delay so hedges can be unwound safely." },
    ],
  },
  {
    slug: "methodology", title: "How the numbers work", blurb: "Funding normalisation, costs, risk checks and data sources.", read: "5 min",
    blocks: [
      { h: "Data" },
      { ul: [
        "Funding, open interest, 24h volume, bid-ask spread and basis for every perpetual on Solana perp DEXes (Pacifica, Phoenix and others CoinGecko lists) come from the CoinGecko derivatives tickers endpoint.",
        "Token names, logos and prices come from CoinGecko coin data, and each token's Solana mint from CoinGecko's platform map.",
        "The spot leg uses CoinGecko on-chain data: the deepest Solana pools where the token trades against USDC or USDT, with liquidity, fee and 24h volume. Hedge risk uses 30 days of hourly prices from that pool.",
        "Vault figures are read from the Solana program and its events, never from a database.",
      ] },
      { h: "Normalising funding" },
      { p: "CoinGecko reports funding as a percent per settlement. Janus divides it by the venue's settlement interval to get percent per hour, then multiplies by 8,760 for APR. Pacifica and Phoenix both settle every hour, so 0.00125% is 10.95% APR. A centralised exchange paying 0.01% every 8 hours would be the same rate." },
      { h: "Pairs" },
      { ul: ["Spot vs perp: short the Solana perp paying the most funding and hold the same size of the token from Solana DEX pools (routed through Jupiter on mainnet). Stocks use their xStock token on Solana (NVDAx, SPYx...).", "Perp vs perp: when two Solana perp DEXes list the same token, short where funding is highest and long where it is lowest."] },
      { h: "Costs" },
      { ul: [
        "Taker fee on open and close for every leg, at each venue's base-tier rate.",
        "The bid-ask spread of each perp.",
        "For spot legs, the pool fee on both swaps and a constant-product price impact estimate. Concentrated pools usually fill better, so this is an upper bound.",
      ] },
      { p: "Net APR = (gross hourly spread × hold hours − round-trip cost) ÷ hold hours × 8,760. Breakeven is the hours of funding needed to pay back the costs." },
      { h: "Risk checks" },
      { ul: [
        "Block: a perp leg under $100K open interest, funding that does not pay the short side, costs that take longer than the 14-day hold to earn back, spot impact above 1%.",
        "Warn: size above 2% of a leg's open interest, bid-ask above 0.15%, perp more than 0.5% from its index, a pool under $250K, breakeven past half the hold.",
        "Info: watch-only venues (GMTrade, BULK) whose funding is not yet verified as comparable, markets with no reported bid-ask (0.05% assumed), pools without a published fee (fee read from the pool tier, else 0.25% assumed).",
        "Excluded: Drift (exploited April 2026) and pool-based perps without a funding rate such as Jupiter Perps.",
      ] },
      { h: "Hedge leverage" },
      { p: "The short leg must survive a 4-sigma daily move. Janus measures hourly volatility from the Solana pool and caps leverage so that move uses at most 75% of margin." },
    ],
  },
  {
    slug: "program", title: "Program reference", blurb: "Accounts, instructions, events and errors of janus_vault.", read: "5 min",
    blocks: [
      { h: "Deployment" },
      { ul: ["Program id: CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq (devnet).", "Written in Anchor 0.32. One vault per stablecoin mint."] },
      { h: "Accounts" },
      { ul: [
        "Config [\"config\"]: admin, keeper, paused, insurance fee in bps (max 20%).",
        "Vault [\"vault\", mint]: total assets, pending withdrawals, total yield, insurance total, cap, withdrawal delay, harvest count.",
        "Share mint [\"shares\", vault], vault tokens [\"vault_tokens\", vault], insurance tokens [\"insurance\", vault]: all owned by the vault PDA.",
        "WithdrawalRequest [\"withdrawal\", vault, id]: user, shares, assets, unlock time, completed.",
      ] },
      { h: "Share price" },
      { p: "price = total assets ÷ share supply. A deposit mints amount × supply ÷ total assets shares. A harvest raises total assets, so every share is worth more." },
      { h: "Instructions" },
      { ul: [
        "deposit(amount): checks pause and cap, moves tokens in, mints shares.",
        "request_withdrawal(shares): burns shares, fixes the asset amount, starts the delay.",
        "complete_withdrawal(): pays out once the delay has passed. Works while paused.",
        "harvest_yield(amount, spread_bps, route): keeper or admin only. Sends the insurance cut to the insurance account and the rest to the vault.",
        "faucet(): devnet only, for the program's own test USDC and USDT mints. 10,000 test tokens per wallet every 6 hours. The app also supports Circle's devnet USDC (faucet.circle.com) once a vault is opened for that mint.",
        "set_paused, set_keeper, set_insurance_fee, update_vault, transfer_admin: admin only.",
      ] },
      { h: "Events" },
      { p: "Deposited, WithdrawalRequested, WithdrawalCompleted, YieldHarvested, FaucetClaimed and AdminAction. The Ledger decodes these straight from transaction logs." },
      { h: "Errors" },
      { ul: ["Paused, ZeroAmount, CapExceeded, InsufficientShares, AlreadyCompleted, DelayNotMet, NotYourRequest, NotKeeper, NotAdmin, FeeTooHigh, FaucetCooldown, BadSymbol, BadParam, MathOverflow."] },
    ],
  },
  {
    slug: "keeper", title: "Keeper", blurb: "What the keeper does each cycle and the limits it runs under.", read: "3 min",
    blocks: [
      { h: "Each cycle" },
      { ol: [
        "Pull live funding on Solana perp DEXes and Solana pool data from CoinGecko.",
        "Rank every hedged pair by net APR and drop any that fail a risk check.",
        "Take the best pair above 2% net APR where every perp leg is on a verified venue (Pacifica or Phoenix).",
        "Work out what that pair earned on the vault's deployed capital since the last harvest.",
        "Call harvest_yield with that amount, the gross spread and the route.",
      ] },
      { h: "Limits" },
      { ul: [
        "Deploys at most 80% of vault assets; the rest stays idle for withdrawals.",
        "Settles at most 0.2% of TVL in one harvest and at most 24 hours of accrual.",
        "Harvests each vault at most every 15 minutes.",
        "The keeper key can only call harvest_yield. It cannot withdraw, pause or change settings.",
      ] },
      { h: "Devnet and mainnet" },
      { p: "On devnet the keeper holds a real position on Pacifica testnet, placed with an API agent key that signs orders only. It uses the best passing pair whose Pacifica order book can fill the size; Analytics shows the position and any pairs it skipped. The spot leg is paper-traded at live rates because Solana DEX pools have no devnet liquidity, and the PnL settled on-chain is priced from live mainnet data. On mainnet the same keeper trades Pacifica mainnet, buys spot through Jupiter, and settles realised PnL." },
      { h: "Running it" },
      { code: "npm run keeper        # loop every 30 minutes\nnpm run keeper:once   # one cycle\nnpm run keeper -- --dry" },
      { p: "It also runs as /api/keeper/tick on Vercel, called by a scheduled GitHub Action with a shared secret. /api/keeper/status shows what the next cycle would do." },
    ],
  },
  {
    slug: "governance", title: "Governance and safety", blurb: "Who controls what, and what is still to come.", read: "2 min",
    blocks: [
      { h: "Roles" },
      { ul: ["Admin: pause, rotate the keeper, change the insurance cut (max 20%), cap and delay, hand over admin.", "Keeper: harvest only.", "Depositors: deposit, request and claim. A pause never blocks a claim."] },
      { h: "Today on devnet" },
      { p: "The admin is a single key so the team can iterate. Every admin action emits an event that the Governance page lists." },
      { h: "Before mainnet" },
      { ul: ["Admin and upgrade authority move to a Squads multisig with a 24-hour timelock.", "External audit and a public bug bounty.", "Small deposit caps raised in steps."] },
    ],
  },
  {
    slug: "faq", title: "FAQ", blurb: "Quick answers and fixes.", read: "3 min",
    blocks: [
      { h: "General" },
      { p: "Is the yield real? On devnet the rates are real and live, the settlement is a real Solana transaction, and the perp leg is a real position on Pacifica testnet. Only the spot leg is paper-traded, because Solana DEX pools have no devnet liquidity, and the yield paid into the vault is calculated from live rates rather than realised fills. Test tokens have no value." },
      { p: "How much can I earn? It moves with the market. Analytics shows the current best net APR and the vault shows a trailing APY from what was actually paid. Neither is a promise." },
      { p: "What fees are there? The program sends a share of each harvest (5% today) to the insurance fund. No deposit or withdrawal fees beyond Solana network fees." },
      { h: "Troubleshooting" },
      { ul: [
        "Wallet will not connect: unlock it, switch it to devnet, refresh.",
        "\"You need a little devnet SOL\": get SOL from faucet.solana.com.",
        "Faucet cooldown: each wallet can claim once every 6 hours.",
        "Claim is disabled: the countdown has not finished.",
        "Numbers look stale: market data refreshes every 30 seconds.",
      ] },
      { h: "Support" },
      { p: "Reach the team on X at @janusprotocol_ or in the Discord." },
    ],
  },
];

export const getDoc = (slug: string) => DOCS.find((d) => d.slug === slug);
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
