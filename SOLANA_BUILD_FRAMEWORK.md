# Janus on Solana: full build framework (top to bottom)

Goal: a Solana vault where users deposit USDC and receive jUSDC. A keeper runs a delta-neutral funding-rate strategy and reports profit. Exits take 48 hours. 5% of profit goes to an insurance fund. Admin power sits behind a Squads multisig with a timelock.

Status today: the frontend (`janus-app/`) is finished and runs in preview mode. Everything below is what is left.

How to use this doc: go phase by phase. Do not start a phase until the previous phase's "Done when" list is true. Anything marked VERIFY is something I could not confirm from here; check it against current docs before building on it.

---

## 0. Decisions to lock before writing code

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Where do the legs run? | **Multi-venue.** Solana is the home of the vault (deposits, jUSDC, exits, insurance, governance). The keeper runs legs across many venues: Pacifica (Solana), Hyperliquid, Lighter, Aster and CEX sub-accounts (Binance, Bybit and so on), both perp-vs-perp and perp-vs-spot. | You want many markets and many spreads, not one venue. Solana alone has too few funding-paying perp venues. |
| D2 | Who can move vault money to venues? | The program sends USDC only to a multisig-approved allow-list of venue deposit addresses. The keeper holds trade-only keys (no withdrawal permission) on every venue. Withdrawals from a venue can only go back to the vault. | A hacked keeper must not be able to take funds out. |
| D3 | How does profit get recorded? | Phase 1: keeper reports, program enforces a max change per report. Phase 2: program reads the venue account equity on-chain (NAV). | Bounds damage from a bad or hacked keeper; later removes the trust. |
| D4 | What happens to shares on withdraw request? | Shares are escrowed (not burned) until claim, so the exiting user still carries PnL during the 48h. | Fair to remaining depositors; no free option to exit before a loss. |
| D5 | Liquidity at claim time | Keep a minimum idle USDC buffer (start 10%) and track pending withdrawals so the keeper unwinds in time. | Otherwise claims fail when funds are in the venue. |
| D6 | Admin | Squads multisig (5-of-9 for mainnet, 2-of-3 on devnet) + timelock. | Matches the product promise. |
| D7 | Fee | 5% of profit only, sent to the insurance account. | Matches the site copy. |
| D8 | Cluster order | localnet -> devnet -> mainnet-beta with TVL cap. | Standard. |

Venue reality check (researched Nov 2026, VERIFY again before building):
- **Drift is out.** It was exploited on 1 April 2026 (roughly $280-295M) and has been paused since. Do not build on it, its vaults or its SDK.
- **Jupiter Perps, Flash Trade and GMTrade have no classic funding rate** (pool model with borrow fees). They are not funding-harvest legs. Jupiter is still the best way to swap into the spot leg.
- **Pacifica** is the main Solana venue that pays funding (order book, hourly funding, API with agent wallets).
- Solana alone therefore gives you one good perp venue. To get many markets and many spreads, Janus has to be **multi-venue hybrid**: the vault lives on Solana, and the keeper trades on Pacifica plus other venues. Candidate list (each needs its own review): Pacifica (Solana), Hyperliquid, Lighter, Aster, and CEX sub-accounts. Skip anything unaudited, invite-only, or opaque about custody.

Multi-venue architecture:
1. **Home chain:** Solana vault holds all USDC at rest. Exits are always paid from `vault_usdc`.
2. **Venue accounts:** one account per venue, owned by multisig-controlled keys (or CEX sub-accounts with a withdrawal whitelist set to the vault return address). The vault only funds addresses on the on-chain allow-list.
3. **Keeper keys are trade-only:** CEX API keys without withdrawal permission and IP-whitelisted; Hyperliquid/Pacifica agent wallets (can trade, cannot withdraw). Verify this per venue before connecting it.
4. **Moving money:** Solana to Pacifica directly. Solana to Hyperliquid, Lighter or Aster by bridging USDC (Circle CCTP or another audited bridge, VERIFY routes and latency). CEX by deposit address. Plan for minutes to hours of transfer time.
5. **Allocation:** the keeper ranks opportunities by net spread (funding received minus funding paid, fees, slippage, bridge and funding costs) and allocates within hard caps: max share of NAV per venue (start 25%), per asset, per strategy, and a larger idle buffer (start 20%) because moving money back takes time.
6. **Strategies supported:** perp-perp (short where funding is high, long where it is low, across venues) and spot-perp (short perp, long spot on Solana via Jupiter).
7. **NAV and reporting:** the keeper reports per-venue equity and PnL. The program bounds each change per report and rate-limits reports. Add an independent second attestor (another signer or an oracle service) before raising caps, because NAV across off-chain venues cannot be read from the chain.
8. **Proof and transparency:** publish each venue address and balance on the Governance page, with read-only links (explorers for DEX accounts, screenshots or API proofs for CEX).

What this means for trust: depositors trust the keeper operations, the venues and the multisig. This is the same model as the original Janus, now with a Solana vault. Say it plainly in the UI, docs and terms. Yield is variable and can be negative. Do not market a fixed APY.

Also check: some venues restrict jurisdictions, and running a yield product that uses CEXs has regulatory and counterparty implications. Get legal advice before launch.

---

## 1. Architecture

```
Wallet (Phantom/Solflare)
   |  deposit / request_withdraw / claim_withdraw
   v
Next.js frontend  <-- /api/* proxies --  Keeper HTTP (/stats /executions /rates)
   |                                         ^
   v                                         |
Anchor program janus_vault  <-- report_execution / fund_venue / return_from_venue -- Keeper (Node)
   |  CPI                                    |
   v                                         v
Venues: Pacifica, Hyperliquid,         Funding-rate scanner + risk checks
  Lighter, Aster, CEX subaccounts, spot (Jupiter)
   ^
   |
Squads multisig (admin, timelock) ; Helius webhooks -> indexer DB -> /executions
```

| Piece | Built with |
|---|---|
| Vault program | Anchor, Rust. Program name `janus_vault` |
| jUSDC | SPL Token mint, mint authority = vault PDA |
| Exit queue | `WithdrawRequest` PDA with `unlock_ts` |
| Insurance fund | USDC token account owned by vault PDA |
| Admin | Squads multisig set as `config.admin` |
| Keeper | Node.js + TypeScript, `@coral-xyz/anchor`, per-venue SDK/API adapters, Jupiter swap API, Circle CCTP bridge |
| Indexer | Helius webhook or `getSignaturesForAddress` into Postgres or SQLite |
| Frontend | Next.js + wallet-adapter (done) |
| RPC | Helius or Triton (paid, mainnet) |

Repo layout to create next to `janus-app/`:

```
janus-program/   Anchor workspace (programs/janus_vault, tests/)
janus-keeper/    Node service (scanner, strategy, drift, reporter, server)
janus-indexer/   optional, or fold into keeper
scripts/         deploy, init, create-mint, set-authority, simulate
```

---

## 2. Phase 1: Environment (day 1)

1. Install: Rust (`rustup`), Solana/Agave CLI (`sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"`), Anchor via `avm` (`cargo install --git https://github.com/coral-xyz/anchor avm`, then `avm install latest && avm use latest`), Node 20+, Yarn or pnpm. VERIFY current versions and install commands in the Anchor and Solana docs.
2. Create three keypairs and never reuse them across clusters: `deployer.json`, `keeper.json`, `admin-dev.json`. Store mainnet keys in a hardware wallet or Squads, never in the repo. Add `*.json` keypairs and `.env*` to `.gitignore` now.
3. `solana config set --url devnet`; airdrop SOL to deployer and keeper (`solana airdrop 2`, retry or use the web faucet when rate-limited).
4. Get devnet USDC from faucet.circle.com (mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`). Mainnet mint is `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`.
5. `anchor init janus-program`, set `[programs.devnet] janus_vault = "<id>"` after the first `anchor keys list`.

Done when: `anchor build` and `anchor test` run on a blank program, and the deployer has devnet SOL.

---

## 3. Phase 2: The vault program (week 1)

### 3.1 Accounts

- `Config` PDA `["config"]`: `admin`, `pending_admin`, `keeper`, `usdc_mint`, `share_mint`, `fee_bps` (500), `withdraw_delay` (172800), `tvl_cap`, `min_deposit`, `min_idle_bps` (1000), `max_report_bps` (max profit or loss per report as bps of assets), `report_cooldown`, `paused`, `bump`.
- `Vault` PDA `["vault"]`: `total_assets` (USDC base units, including funds at the venue), `idle_assets` (USDC sitting in `vault_usdc`), `venue_assets` (deployed), `total_shares`, `pending_withdraw_shares`, `last_report_ts`, `bump`.
- Token accounts: `vault_usdc` (owner Vault PDA), `insurance_usdc` (owner Vault PDA), `escrow_shares` (jUSDC held while exits are pending, owner Vault PDA).
- `WithdrawRequest` PDA `["wd", user, nonce_u64]`: `user`, `shares`, `unlock_ts`, `claimed`, `bump`.
- Use `u64` for token amounts, `u128` intermediates, `i64` timestamps. Add `#[account(has_one = ...)]` and seed constraints everywhere.

### 3.2 Instructions

1. `initialize(params)`: creates Config, Vault, share mint (6 decimals, mint authority = Vault PDA), `vault_usdc`, `insurance_usdc`, `escrow_shares`.
2. `deposit(amount)`: checks not paused, `amount >= min_deposit`, `total_assets + amount <= tvl_cap`. `shares = amount * (total_shares + 1e6) / (total_assets + 1e6)` rounded down. Transfer USDC in, mint jUSDC, update `idle_assets` and `total_assets`.
3. `request_withdraw(shares)`: transfer jUSDC to `escrow_shares`, create `WithdrawRequest` with `unlock_ts = now + withdraw_delay`, add to `pending_withdraw_shares`. Allowed while paused.
4. `claim_withdraw()`: requires `now >= unlock_ts` and not claimed. `usdc = shares * (total_assets + 1e6) / (total_shares + 1e6)` rounded down (in favour of the vault). Requires `idle_assets >= usdc`, otherwise fail with a clear error (keeper must return funds). Burn escrowed shares, transfer USDC, mark claimed. Allowed while paused.
5. `fund_venue(amount)` (keeper): moves USDC from `vault_usdc` to the whitelisted venue account by CPI. Enforce `idle_after >= total_assets * min_idle_bps / 10000` and a per-call cap.
6. `return_from_venue(amount)` (keeper): moves USDC back from the venue to `vault_usdc`.
7. `report_execution(asset, route, volume, pnl_i64, nav_after)` (keeper): rejects if `now - last_report_ts < report_cooldown` or `abs(pnl) > total_assets * max_report_bps / 10000`. If profit: `fee = pnl * fee_bps / 10000` transferred to `insurance_usdc` (from `vault_usdc` or venue as appropriate), the rest added to `total_assets`. If loss: draw from `insurance_usdc` first, then reduce `total_assets`. Emit `ArbitrageExecuted`.
8. `set_params`, `pause`, `unpause`, `rotate_keeper`, `propose_admin`, `accept_admin`: admin only. Parameter changes should go through the multisig timelock (see Phase 6).
9. `withdraw_insurance(amount, to)`: admin only, only to a whitelisted address, only to cover documented losses.

### 3.3 Events (for the Ledger and audit trail)

`Deposited`, `WithdrawRequested`, `WithdrawClaimed`, `ArbitrageExecuted{asset, route, volume, spread, pnl, fee}`, `InsuranceFunded`, `InsuranceUsed`, `ParamsUpdated`, `KeeperRotated`, `Paused`, `Unpaused`, `VenueFunded`, `VenueReturned`. Emit with `emit!` (or `emit_cpi!` if logs get truncated).

### 3.4 Security rules (non-negotiable)

- Checked math (`checked_add/mul/div`) everywhere, `u128` intermediates, round against the user on withdraw and deposit.
- Validate every account: mint equals `config.usdc_mint`, token account owner equals the Vault PDA, program IDs equal the expected ones (token program, venue program).
- Never trust `remaining_accounts` without validating each one.
- Reload accounts after any CPI that changes balances.
- Close and re-init attack checks: use `init` (not `init_if_needed`) unless you validate carefully.
- The keeper key can only call `fund_venue`, `return_from_venue`, `report_execution`. It cannot change params, withdraw insurance or send funds anywhere except the whitelisted venue account.
- Pause must never block `claim_withdraw` of an unlocked request.
- Upgrade authority: keep it on the deployer only until devnet is stable, then move it to the Squads multisig, then (optionally) revoke it after the audit.

### 3.5 Tests

- Unit and integration tests with `anchor test`, plus LiteSVM or Bankrun for fast time-travel (`unlock_ts` tests).
- Cases: first-depositor inflation attack, rounding dust, deposit then instant request then claim before delay (must fail), claim at exactly `unlock_ts`, claim with insufficient idle, loss larger than insurance, report too large, report too soon, wrong keeper, wrong mint, paused deposit, paused claim (must succeed), cap exceeded, duplicate claim.
- Property tests / fuzzing with Trident: invariant `total_assets == idle_assets + venue_assets` and `sum(user value) <= total_assets`.

Done when: all tests pass, the share-price math is documented in a README, and the program is deployed to devnet with `anchor deploy`.

---

## 4. Phase 3: Frontend wiring (a few days, can overlap Phase 2)

The frontend is finished. The single seam is `janus-app/lib/janus-program.ts`.

1. `anchor build`. Copy `target/idl/janus_vault.json` to `janus-app/lib/idl/` and `target/types/janus_vault.ts` next to it.
2. Set `.env.local`: `NEXT_PUBLIC_SOLANA_CLUSTER=devnet`, `NEXT_PUBLIC_RPC_URL=<helius devnet>`, `NEXT_PUBLIC_JANUS_PROGRAM_ID=<program id>`. Setting the program id turns off preview mode automatically (`isPreview`).
3. Implement in `lib/janus-program.ts` with `new Program(idl, new AnchorProvider(connection, wallet, {}))` from `useAnchorWallet()`:
   - `getVaultStats()`: fetch the `Vault` account, compute `sharePrice = (total_assets + 1e6) / (total_shares + 1e6)`; TVL = `total_assets / 1e6`; insurance balance from `insurance_usdc`.
   - `getPosition(owner)`: jUSDC balance of the wallet ATA, value = shares x price.
   - `deposit(amount)`: create the user's jUSDC ATA if missing (idempotent), call `deposit`.
   - `requestWithdraw(shares)`, `claimWithdraw(request)`.
   - `getWithdrawRequests(owner)`: `program.account.withdrawRequest.all([memcmp on user])`.
4. Replace the preview store in `app/app/page.tsx` and `app/portfolio/page.tsx` with these calls. Keep the same toasts, but link to the Solscan transaction. Add transaction states: signing, confirming (use `confirmed` commitment and show a spinner), success, failure with the decoded Anchor error message.
5. Replace sample data: `/api/stats` reads the Vault account (or keeper `/stats`), `/api/executions` reads the indexer, `/api/funding-rates` reads keeper `/rates`. Analytics history comes from the indexer (daily snapshots). Governance reads the Squads multisig and Config accounts.
6. Remove "Preview" notices when their data source is live. Do not leave sample numbers on a live page.

Done when: on devnet, a real wallet can deposit, request, wait 48h (or a short delay on devnet via `withdraw_delay`), and claim, and the Portfolio matches Solscan.

---

## 5. Phase 4: Keeper (week 2)

Services in `janus-keeper/`:

1. Scanner: every 15 minutes fetch funding for each market on every approved venue through one adapter interface (`getFunding`, `getEquity`, `open`, `close`, `deposit`, `withdraw`; per-venue API or SDK; VERIFY endpoints and the funding interval, then normalise to per 8 hours) and normalise to a per-8-hour rate. Store a history table for the analytics page.
2. Strategy: for each market compute funding received on the short perp minus costs. Pick opportunities where `net spread = funding received - costs (taker fees, slippage, borrow)` clears a minimum (start at 0.02% per 8h) and liquidity is sufficient. Size at 1x, no leverage on the hedged notional beyond what keeps the margin ratio safe.
3. Risk checks before every action: venue health, oracle staleness, margin ratio above a safe floor, per-asset and total exposure caps, kill switch if funding flips negative beyond a threshold, kill switch if `abs(net delta) > X%` of notional.
4. Execution: build both legs, send with priority fees and a compute-unit limit, retry with a fresh blockhash, idempotency key per execution so a retry never doubles a trade.
5. Reporting: after a position is closed or a funding period settles, compute realized PnL and call `report_execution`. Log the tx signature.
6. Liquidity management: read `pending_withdraw_shares` and `unlock_ts` of open requests; unwind early enough that `idle_assets` covers claims. Call `return_from_venue`.
7. HTTP server: `GET /stats`, `/executions`, `/rates` (shapes already match the Next.js API routes' `fetch` handlers; see `app/api/*`).
8. Ops: structured logs, health endpoint, alerting (Telegram or PagerDuty) on any failed execution, low SOL balance, margin ratio warning, stale scanner. Run it with a process manager or a container on a host with a static IP; keep the keeper key in a secret manager, not in the image.

Done when: the keeper runs unattended on devnet for 7 days, every execution appears on-chain and in the Ledger, and a forced failure (kill the RPC, send a bad price) fails safe.

---

## 6. Phase 5: Indexer and data (parallel)

- Use a Helius webhook (enhanced transactions) filtered on the program id, or poll `getSignaturesForAddress`. Decode Anchor events with the IDL `EventParser`.
- Tables: `executions`, `deposits`, `withdrawals`, `daily_snapshots(date, tvl, share_price, apy_30d, insurance)`, `rates(ts, asset, venue, rate)`.
- APY: `apy = ((price_today / price_30d_ago) ^ (365/30) - 1) * 100`. Show it as trailing 30-day and label it as variable.
- Feed the Ledger, Analytics charts, Governance audit trail and landing stats from this DB (keeper or a small API).

---

## 7. Phase 6: Admin, multisig, timelock

1. Create a Squads multisig on devnet (2-of-3) for rehearsal, then mainnet (target 5-of-9). Use Squads v4. VERIFY the current timelock feature and how to configure it.
2. `propose_admin` to the multisig vault address, then `accept_admin` via a Squads transaction. Confirm `config.admin` equals the multisig vault.
3. Set a 24h time lock on the multisig config so parameter changes are visible before they land.
4. Move the program upgrade authority to the multisig (`solana program set-upgrade-authority`).
5. Rehearse on devnet: change a param, pause, rotate the keeper, all through Squads.
6. Frontend: the Governance page reads Config (params) and the multisig (members, threshold, pending transactions) instead of sample proposals.

---

## 8. Phase 7: Security, testing, audit (before any real money)

1. Internal review checklist: every instruction's account constraints, every arithmetic op, every CPI, every authority, every event.
2. Devnet soak: 2 weeks with test users, including adversarial tests (try to drain, front-run, reorder).
3. External: audit by a reputable Solana auditor, or at minimum a structured review plus a public bug bounty (Immunefi) before raising caps. Budget time for fixes and a re-review.
4. Verified build: publish with `solana-verify` so users can match the on-chain program to source. VERIFY the current tooling.
5. Add a public status/transparency page: program id, multisig address, insurance balance, last report time.

---

## 9. Phase 8: Mainnet beta

1. Fund the deployer with enough SOL for deploy rent (program size x rent-exempt rate, often several SOL; check `solana program deploy --max-len` and `solana rent <bytes>`), plus keeper SOL for fees and priority fees.
2. Deploy to mainnet-beta, run `initialize` with: `tvl_cap` small (start 25-50k USDC), `min_deposit` 10 USDC, `withdraw_delay` 172800, `fee_bps` 500, `min_idle_bps` 1000.
3. Transfer admin and upgrade authority to the multisig. Verify on Solscan.
4. Set mainnet env on Vercel (`janus-app` root): cluster, paid RPC, program id, `KEEPER_URL`. Use a paid RPC and rate-limit protection; the public endpoint is not enough.
5. Seed the insurance fund with team USDC before accepting deposits.
6. Soft launch to a small allowlist, watch the keeper and margin ratios for a week, then raise the cap in steps (each through the multisig timelock).
7. Runbooks (write them down before launch): keeper down, venue halted, depeg of USDC, bug found (pause, communicate, exit-only mode), keeper key compromised (rotate), RPC outage, negative funding for a long period.

---

## 10. Frontend changes needed when live

| File | Change |
|---|---|
| `lib/janus-program.ts` | Real reads and writes (Phase 3). |
| `app/app/page.tsx` | Replace `previewDeposit` / `previewRequestWithdraw` calls; real tx flow and errors. |
| `app/portfolio/page.tsx` | Read withdrawal requests on-chain; remove "skip the wait" and reset links. |
| `app/analytics/page.tsx` | Replace `sampleApy` / `sampleTvl` with indexer snapshots. |
| `app/api/*` | Point at keeper/indexer; remove sample fallbacks or keep with a clear "offline" state. |
| `app/governance/page.tsx` | Read Config + Squads; remove sample proposals and audit rows. |
| `lib/sample-data.ts` | Delete once nothing imports it. |
| Landing, docs, blog | Update the venue list, fee and APY wording to match what the keeper really does. |
| `lib/preview-store.ts` | Delete. |

---

## 11. Timeline (one builder, focused)

| Week | Goal |
|---|---|
| 1 | Toolchain, program with tests, devnet deploy, frontend reads/writes wired |
| 2 | Keeper with Pacifica adapter first, then a second venue adapter, bridge test with small funds, indexer, ledger live from chain |
| 3 | Multisig + timelock rehearsal, security review, soak test, fix list |
| 4 | Audit/bounty prep, mainnet deploy with tiny cap, runbooks, soft launch |

Audits and fixes can add weeks; plan for it.

---

## 12. Launch checklist (all must be true)

- [ ] Program tests green, invariants fuzzed, no open high/critical findings
- [ ] External review done or bounty live
- [ ] Verified build matches on-chain program
- [ ] Admin and upgrade authority held by the multisig
- [ ] Keeper key cannot move funds anywhere except the whitelisted venue
- [ ] Insurance fund seeded
- [ ] TVL cap set and tested
- [ ] Withdraw delay tested end to end on mainnet with real funds (team)
- [ ] Alerts firing to a phone
- [ ] Docs, terms and copy match real behaviour (no sample venues or markets that are not really traded, no promised APY, trust model stated honestly)
- [ ] Runbooks written and rehearsed once
- [ ] Legal review of terms and jurisdictions (I am not a lawyer; get proper advice)

---

## 13. Risks to keep in front of you

Smart contract bugs, keeper compromise, venue failure or halt, negative funding periods, liquidation of a hedge leg in a sharp move, oracle issues, USDC depeg, RPC outages during a volatile hour, and regulatory exposure for a yield product. The design above limits each (caps, buffers, multisig, insurance, pause) but none is zero. Say so in the product.
