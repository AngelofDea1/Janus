# Security and trust model

## What the program guarantees

- **Deposits are accounted, not counted.** Share price is `total_assets / share_supply`, where `total_assets` only changes through `deposit`, `request_withdrawal` and `harvest_yield`. Tokens sent straight to the vault account do not move the price, so the first-depositor inflation attack does not work.
- **The keeper cannot take funds.** `harvest_yield` only transfers from the keeper's own token account into the vault and the insurance account. There is no instruction that sends vault tokens anywhere except a user's own withdrawal.
- **Withdrawals are locked in when requested.** `request_withdrawal` burns shares and fixes the amount owed, rounding down in the vault's favour. `complete_withdrawal` pays exactly that amount after the delay and works while the vault is paused.
- **Checked maths.** Every multiply and divide goes through `u128` with overflow checks; `overflow-checks = true` in the release profile.
- **Account validation.** Every account is bound by PDA seeds or `has_one` constraints; withdrawal requests check the caller is the owner.
- **Insurance cut is capped** at 20% by the program.

## What you are trusting today (devnet)

| Area | Today | Before mainnet |
|---|---|---|
| Admin | A single key can pause, change the keeper, fee, cap and delay | Squads multisig with a 24h timelock |
| Upgrade authority | Deployer key | Moved to the multisig, then a verified build |
| Keeper PnL | Computed from live market data; the Pacifica leg is a real testnet position, the spot leg is paper-traded | Realised PnL from venue fills, bounded per report |
| Pacifica access | An API agent key on a testnet account signs orders; the account's wallet key never reaches the server | Agent key on a dedicated mainnet account, IP-allow-listed, with the account's withdrawal rights kept off the server |
| Faucet | `faucet` and `admin_mint` exist for test mints | Removed from the mainnet build |
| Audit | None | External audit and a public bug bounty |

## Known limitations

- Funds do not leave the vault on devnet, so withdrawal liquidity is never short. On mainnet, capital sent to Pacifica must be returned before large exits; the program will need a venue allow-list and an idle-buffer check (see the roadmap in the README).
- `update_vault` changes cap and delay immediately. A timelock belongs in the multisig, not the program.
- The Pacifica agent key can place and cancel orders for its account. Pacifica's docs do not state whether an agent key can withdraw, so Janus treats it as sensitive: it lives only in server environment variables and is used only on testnet.
- Market data comes from CoinGecko. If it is stale or wrong, the keeper skips rather than guesses: it only trades verified venues and refuses pairs that fail any check.

## Reporting

Please report vulnerabilities privately to the team on X ([@janusprotocol_](https://x.com/janusprotocol_)) rather than in a public issue.
