// Solana Mints & Program IDs
export const SOL_MINT = 'So11111111111111111111111111111111111111112' as const;
export const USDC_MAINNET_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' as const;
// Devnet uses the Janus test USDC minted by the vault program's faucet (see janus-program/scripts/setup-devnet.ts)
export const USDC_DEVNET_MINT = (process.env.NEXT_PUBLIC_JANUS_USDC_MINT || 'AzXayGrp97qvXVfHHNcx3BA5uu8NAfJhU9yxdJExxBDL');

// Default to Devnet / Mainnet based on environment
export const SOLANA_NETWORK = (process.env.NEXT_PUBLIC_SOLANA_NETWORK || 'devnet') as 'mainnet-beta' | 'devnet';
export const USDC_MINT = SOLANA_NETWORK === 'mainnet-beta' ? USDC_MAINNET_MINT : USDC_DEVNET_MINT;

// Janus Solana Vault Program ID (PDA based architecture)
export const JANUS_PROGRAM_ID = process.env.NEXT_PUBLIC_JANUS_PROGRAM_ID || 'JanusVault11111111111111111111111111111111';
export const JANUS_VAULT_PDA = process.env.NEXT_PUBLIC_JANUS_VAULT_PDA || 'JanusUSDCVaultPDA111111111111111111111111111';
export const JANUS_TREASURY_PDA = process.env.NEXT_PUBLIC_JANUS_TREASURY_PDA || 'JanusTreasuryPDA111111111111111111111111111';


// ─── Supported Solana Perp & Spot Arbitrage Venues ──────────────────────────────
export interface PerpDexVenue {
  id: string;
  name: string;
  type: 'perp' | 'spot' | 'clmm';
  status: 'active' | 'monitoring' | 'beta';
  website: string;
  logo: string;
  description: string;
  supportedAssets: string[];
}

export const SOLANA_PERP_DEXES: PerpDexVenue[] = [
  {
    id: 'drift',
    name: 'Drift Protocol',
    type: 'perp',
    status: 'active',
    website: 'https://drift.trade',
    logo: '/tokens/drift.png',
    description: 'Premier Solana perpetual exchange with dynamic orderbooks and hourly funding rates.',
    supportedAssets: ['SOL', 'BTC', 'ETH', 'JUP', 'PYTH', 'BONK', 'WIF', 'RENDER']
  },
  {
    id: 'jupiter-perps',
    name: 'Jupiter Perps',
    type: 'perp',
    status: 'active',
    website: 'https://jup.ag/perps',
    logo: '/tokens/jup.png',
    description: 'LP-backed perpetual trading on Solana with real-time dynamic borrowing fees.',
    supportedAssets: ['SOL', 'BTC', 'ETH']
  },
  {
    id: 'flash-trade',
    name: 'Flash Trade',
    type: 'perp',
    status: 'active',
    website: 'https://flash.trade',
    logo: '/tokens/flash.png',
    description: 'Pool-backed perpetual DEX with zero price impact and dynamic funding rates.',
    supportedAssets: ['SOL', 'BTC', 'ETH', 'PYTH']
  },
  {
    id: 'zeta',
    name: 'Zeta Markets (ZX)',
    type: 'perp',
    status: 'active',
    website: 'https://dex.zeta.markets',
    logo: '/tokens/zeta.png',
    description: 'CLOB-based perpetual futures protocol natively built for Solana high frequency trading.',
    supportedAssets: ['SOL', 'BTC', 'ETH', 'JUP']
  },
  {
    id: 'adrena',
    name: 'Adrena Protocol',
    type: 'perp',
    status: 'active',
    website: 'https://adrena.xyz',
    logo: '/tokens/adrena.png',
    description: 'Next-gen decentralized perps engine on Solana with transparent risk parameters.',
    supportedAssets: ['SOL', 'BTC', 'JTO', 'BONK']
  },
  {
    id: 'mango-v4',
    name: 'Mango Markets (v4)',
    type: 'perp',
    status: 'active',
    website: 'https://mango.markets',
    logo: '/tokens/mango.png',
    description: 'Full-suite Solana margin and perpetual contracts with continuous funding.',
    supportedAssets: ['SOL', 'BTC', 'ETH', 'MNGO']
  },
  {
    id: 'decperp',
    name: 'DecPerp',
    type: 'perp',
    status: 'monitoring',
    website: 'https://decperp.com',
    logo: '/tokens/decperp.png',
    description: 'Decentralized perpetual contract platform on Solana.',
    supportedAssets: ['SOL', 'BTC']
  },
  {
    id: 'raydium-clmm',
    name: 'Raydium (CLMM & CPMM)',
    type: 'clmm',
    status: 'active',
    website: 'https://raydium.io',
    logo: '/tokens/raydium.png',
    description: 'Core Solana liquidity layer used for spot leg executions and concentrated yield.',
    supportedAssets: ['SOL', 'USDC', 'JUP', 'BONK', 'RAY']
  },
  {
    id: 'orca-whirlpools',
    name: 'Orca (Whirlpools)',
    type: 'clmm',
    status: 'active',
    website: 'https://orca.so',
    logo: '/tokens/orca.png',
    description: 'Capital-efficient concentrated liquidity pools for spot hedging and basis rebalancing.',
    supportedAssets: ['SOL', 'USDC', 'ORCA', 'ETH', 'BTC']
  },
  {
    id: 'meteora-dlmm',
    name: 'Meteora DLMM',
    type: 'spot',
    status: 'active',
    website: 'https://meteora.ag',
    logo: '/tokens/meteora.png',
    description: 'Dynamic liquidity market maker with volatility-based dynamic fee harvesting.',
    supportedAssets: ['SOL', 'USDC', 'MET', 'JUP']
  }
];

// Explorer helper
export const getSolscanTxUrl = (txHash: string) => {
  const cluster = SOLANA_NETWORK === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/tx/${txHash}${cluster}`;
};

export const getSolscanAddressUrl = (address: string) => {
  const cluster = SOLANA_NETWORK === 'devnet' ? '?cluster=devnet' : '';
  return `https://solscan.io/account/${address}${cluster}`;
};


