import { Connection, clusterApiUrl, Commitment } from '@solana/web3.js';

export type SolanaNetwork = 'mainnet-beta' | 'devnet';

export const CURRENT_NETWORK: SolanaNetwork = 
  (process.env.NEXT_PUBLIC_SOLANA_NETWORK as SolanaNetwork) || 'devnet';

export const RPC_ENDPOINT = 
  process.env.NEXT_PUBLIC_SOLANA_RPC || 
  (CURRENT_NETWORK === 'mainnet-beta' 
    ? 'https://api.mainnet-beta.solana.com' 
    : clusterApiUrl('devnet'));

export const DEFAULT_COMMITMENT: Commitment = 'confirmed';

export const solanaConnection = new Connection(RPC_ENDPOINT, {
  commitment: DEFAULT_COMMITMENT,
  confirmTransactionInitialTimeout: 60_000,
});

/**
 * Returns a Solscan or Solana Explorer link for a transaction hash or account
 */
export function getExplorerUrl(
  identifier: string, 
  type: 'tx' | 'address' = 'tx',
  network: SolanaNetwork = CURRENT_NETWORK
): string {
  const clusterParam = network === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/${type}/${identifier}${clusterParam}`;
}
