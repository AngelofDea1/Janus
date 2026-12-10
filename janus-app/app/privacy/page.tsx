import Legal from "@/components/ui/Legal";
export const metadata = { title: "Privacy | Janus" };

export default function Privacy() {
  return (
    <Legal title="Privacy Policy" date="December 2026" sections={[
      ["1. Information we collect", "Janus is a decentralized application on Solana. You do not need an account, and we do not collect personal data such as names, email addresses or phone numbers."],
      ["2. On-chain data", "When you use Janus, your wallet address and transactions become part of the public Solana ledger. This data is public and immutable. We do not control the network and cannot delete or alter it."],
      ["3. Local storage", "Your wallet adapter may remember the last wallet you connected. Janus does not use cookies or local storage for tracking or analytics."],
      ["4. Third-party services", "The interface relies on third parties such as Solana RPC providers, CoinGecko for market data (requested by our server, not your browser) and wallets like Phantom and Solflare. They may have their own privacy policies covering IP addresses or other metadata, which we encourage you to review."],
      ["5. Changes", "We may update this policy from time to time. Changes appear on this page with an updated effective date. Continued use means you accept them."],
    ]} />
  );
}
