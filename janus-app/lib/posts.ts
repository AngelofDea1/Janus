import type { Block } from "./docs";
export interface Post { slug: string; title: string; date: string; excerpt: string; blocks: Block[] }

export const POSTS: Post[] = [
  {
    slug: "a-one-hour-rate-is-not-an-eight-hour-rate",
    title: "A 1-hour rate is not an 8-hour rate",
    date: "December 2026",
    excerpt: "The most common mistake in funding arbitrage dashboards, and how Janus avoids it.",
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
    title: "How to try Janus on Solana devnet",
    date: "December 2026",
    excerpt: "From an empty wallet to a claimed withdrawal in about five minutes.",
    blocks: [
      { p: "Janus is live on Solana devnet. Every step below is a real transaction on devnet with free test tokens. Nothing here uses real money." },
      { h: "Step 1: Set up your wallet" },
      { ol: ["Install Phantom, Solflare or Backpack.", "Switch it to devnet (in Phantom: Settings, Developer settings, Testnet mode).", "Get devnet SOL for fees from faucet.solana.com."] },
      { h: "Step 2: Claim test USDC" },
      { p: "Open Trade, connect, and press Claim under Test USDC. The vault program mints 10,000 test USDC to your wallet. You can claim again every 6 hours." },
      { h: "Step 3: Deposit" },
      { p: "Enter an amount, press Deposit and approve. You receive jUSDC at the current price. The toast links to the transaction on Solscan." },
      { h: "Step 4: Watch it earn" },
      { p: "The keeper checks every 30 minutes and harvests when a pair on a Solana perp DEX clears every check. Each harvest raises the jUSDC price and shows up on the Ledger with the pair it priced." },
      { h: "Step 5: Withdraw" },
      { p: "On the Withdraw tab, request a withdrawal. On devnet the delay is 2 minutes. When the countdown in Portfolio finishes, press Claim." },
      { note: "On devnet the hedge legs are simulated at live CoinGecko rates and the resulting PnL is settled on-chain. Test tokens have no value." },
    ],
  },
];
export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);
