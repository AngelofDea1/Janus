# janus_vault

Anchor program behind Janus. Deployed on Solana devnet at [`CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq`](https://solscan.io/account/CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq?cluster=devnet).

## Accounts

| Account | Seeds | Holds |
|---|---|---|
| `Config` | `["config"]` | admin, keeper, paused, insurance fee (bps) |
| `Vault` | `["vault", mint]` | total assets, pending withdrawals, yield, insurance, cap, delay, harvest count |
| share mint | `["shares", vault]` | jUSDC / jUSDT, authority = vault PDA |
| vault tokens | `["vault_tokens", vault]` | deposited stablecoins |
| insurance tokens | `["insurance", vault]` | the insurance fund |
| `WithdrawalRequest` | `["withdrawal", vault, id]` | owner, shares, assets, unlock time |
| `FaucetClaim` | `["claim", mint, user]` | last devnet faucet claim |

## Instructions

| Instruction | Who | What |
|---|---|---|
| `deposit(amount)` | anyone | mints shares at `total_assets / supply` |
| `request_withdrawal(shares)` | holder | burns shares, fixes the amount, starts the delay |
| `complete_withdrawal()` | requester | pays out after the delay, even when paused |
| `harvest_yield(amount, spread_bps, route)` | keeper or admin | capped at 50% APR on vault assets since the last harvest (at most 7 days); insurance cut to the insurance account, the rest to the vault |
| `faucet()` | anyone, devnet | 10,000 test tokens every 6 hours |
| `set_paused`, `set_keeper`, `set_insurance_fee`, `update_vault`, `transfer_admin` | admin | settings |
| `initialize_config`, `create_test_mint`, `initialize_vault`, `admin_mint` | admin | setup |

Events: `Deposited`, `WithdrawalRequested`, `WithdrawalCompleted`, `YieldHarvested`, `FaucetClaimed`, `AdminAction`. Errors are listed in `src/lib.rs` and decoded by the app.

## Build and test

Requires Rust and the Solana CLI (Agave 2.3) with SBF platform tools v1.52; Anchor 0.32.1 for `anchor build`/`deploy`. CI runs exactly this on every push (`.github/workflows/ci.yml`, job `program`): 18 end-to-end checks covering deposits, share price, keeper-only harvests, the harvest cap, the insurance cut, timelocked withdrawals, ownership checks, pause and the vault cap.

```bash
cargo-build-sbf --tools-version v1.52 --manifest-path programs/janus-vault/Cargo.toml --sbf-out-dir target/deploy   # or: anchor build
# local validator test
solana-test-validator --reset --bpf-program CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq target/deploy/janus_vault.so
npm install && RPC_URL=http://127.0.0.1:8899 npm test
```

## Deploy to devnet

```bash
anchor deploy --provider.cluster devnet
npm run setup:devnet   # config, test mints, USDC and USDT vaults, keeper funding; writes deployment.devnet.json
```

The devnet deployment uses a 2-minute withdrawal delay so the full flow can be tried in one sitting, and a 5% insurance cut.
