const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const fs = require('fs');
const {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  clusterApiUrl,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');

const DEPLOYMENT_PATH = path.join(__dirname, '../janus-program/deployment.devnet.json');
const deployment = JSON.parse(fs.readFileSync(DEPLOYMENT_PATH, 'utf-8'));

const PROGRAM_ID = new PublicKey(deployment.programId);
const CONFIG_PDA = new PublicKey(deployment.config);
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const DEPOSIT_DISCRIMINATOR = Buffer.from([242, 35, 198, 137, 82, 225, 242, 182]);

function getAta(mint, owner) {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0];
}

async function main() {
  const asset = (process.argv[2] || 'USDC').toUpperCase();
  const wholeTokens = Number(process.argv[3] || 100);
  const a = deployment.assets[asset];
  if (!a) throw new Error(`Unknown asset ${asset}. Use USDC or USDT.`);

  const rpc = process.env.SOLANA_RPC || clusterApiUrl('devnet');
  const connection = new Connection(rpc, 'confirmed');

  const keyPath = process.env.KEEPER_KEYPAIR_PATH || path.join(__dirname, '../janus-program/keys/keeper.json');
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyPath, 'utf-8'))));

  const assetMint = new PublicKey(a.mint);
  const shareMint = new PublicKey(a.shareMint);
  const vault = new PublicKey(a.vault);
  const vaultTokens = new PublicKey(a.vaultTokens);
  const userToken = getAta(assetMint, payer.publicKey);
  const userShares = getAta(shareMint, payer.publicKey);

  const amount = BigInt(Math.round(wholeTokens * 1e6));
  const data = Buffer.alloc(16);
  DEPOSIT_DISCRIMINATOR.copy(data, 0);
  data.writeBigUInt64LE(amount, 8);

  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: CONFIG_PDA, isSigner: false, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: assetMint, isSigner: false, isWritable: false },
      { pubkey: shareMint, isSigner: false, isWritable: true },
      { pubkey: vaultTokens, isSigner: false, isWritable: true },
      { pubkey: userToken, isSigner: false, isWritable: true },
      { pubkey: userShares, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  console.log(`Depositing ${wholeTokens} ${asset} into Devnet vault ${vault.toBase58()}...`);
  const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [payer], {
    commitment: 'confirmed',
  });
  console.log(`✅ Deposit confirmed!`);
  console.log(`Solscan: https://solscan.io/tx/${sig}?cluster=devnet`);
}

main().catch((err) => {
  console.error('❌ Deposit failed:', err.message);
  if (err.logs) console.error(err.logs.slice(-5).join('\n'));
  process.exit(1);
});
