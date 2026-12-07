import type { Block } from "./docs";
export interface Post { slug: string; title: string; date: string; excerpt: string; blocks: Block[] }

export const POSTS: Post[] = [
  {
    slug: "how-to-use-janus-on-devnet",
    title: "How to try Janus on Solana devnet",
    date: "November 2026",
    excerpt: "Four steps from empty wallet to your first simulated deposit.",
    blocks: [
      { p: "Janus is running on Solana devnet in preview mode. You can walk through the full flow with free test tokens. Nothing here uses real money." },
      { h: "Step 1: Set up your wallet" },
      { ol: ["Install Phantom or Solflare.", "Open the wallet settings and switch to Devnet (Developer settings in Phantom)."] },
      { h: "Step 2: Get test tokens" },
      { ul: ["SOL for fees: request devnet SOL from the Solana faucet.", "USDC: claim from faucet.circle.com, choose Solana Devnet and paste your address."] },
      { h: "Step 3: Connect and deposit" },
      { ol: ["Open the Vault and press Connect.", "Pick your wallet and approve.", "Enter an amount, press Deposit and confirm."] },
      { note: "In preview mode the deposit is simulated in your browser, so you can try the whole flow before the program is deployed. Your wallet and USDC balance are real devnet reads." },
      { h: "Step 4: Watch it grow" },
      { p: "Open the Portfolio to see your value, earnings and estimated daily yield, and the Ledger to see keeper executions. When you want out, request a withdrawal and claim after 48 hours." },
    ],
  },
];
export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);
