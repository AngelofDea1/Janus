import Legal from "@/components/ui/Legal";
export const metadata = { title: "Terms | Janus" };

export default function Terms() {
  return (
    <Legal title="Terms of Service" date="December 2026" sections={[
      ["1. Agreement to terms", "By accessing or using the Janus Protocol (the Protocol, we, us), you agree to be bound by these Terms. If you disagree with any part, you may not use the Protocol."],
      ["2. Description of service", "Janus is a non-custodial smart contract system on Solana that facilitates automated delta-neutral funding rate arbitrage. We do not hold your funds. Transactions are executed by open-source on-chain programs."],
      ["3. Risks and disclaimers", "DeFi carries significant risk, including smart contract vulnerabilities, regulatory uncertainty and extreme market volatility. The Protocol is provided as is, without warranties of any kind. Yield is variable and not guaranteed. You are solely responsible for evaluating the risks and may lose some or all of your deposited assets."],
      ["4. Devnet and test tokens", "Janus currently runs on Solana devnet. Test stablecoins from the in-app faucet have no value and cannot be redeemed for anything. On devnet, harvested yield is computed from live market data for hedged positions that are simulated, not opened on real venues."],
      ["5. Third-party data", "Market data is provided by CoinGecko and on-chain pool data by GeckoTerminal. We do not guarantee its accuracy or availability, and nothing shown is investment advice."],
      ["6. User responsibilities", "You are responsible for securing your own private keys and wallets. You agree not to use the Protocol for illegal activity, including money laundering, terrorist financing or circumventing sanctions."],
      ["7. Amendments", "We may amend these Terms at any time without prior notice. Continued use of the Protocol after a change means you accept the new Terms."],
    ]} />
  );
}
