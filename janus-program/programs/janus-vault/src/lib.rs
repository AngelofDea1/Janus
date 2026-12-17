//! Janus Vault: market-neutral funding-rate arbitrage vault on Solana.
//!
//! Port of the Arc JanusVault.sol (ERC-4626 style) to an Anchor program.
//! - Users deposit an SPL stablecoin and receive vault shares (jUSDC / jUSDT).
//! - Withdrawals go through a timelocked queue (request, then complete after the delay).
//! - The keeper harvests arbitrage yield into the vault; a cut goes to the insurance fund.
//! - Admin controls: pause, keeper, cap, delay, APY, admin transfer (point admin at a Squads multisig).
//! - Devnet only: test stablecoin mints with a rate-limited public faucet.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::metadata::{create_metadata_accounts_v3, mpl_token_metadata::types::DataV2, CreateMetadataAccountsV3, Metadata};
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq");

pub const CONFIG_SEED: &[u8] = b"config";
pub const VAULT_SEED: &[u8] = b"vault";
pub const SHARES_SEED: &[u8] = b"shares";
pub const VAULT_TOKENS_SEED: &[u8] = b"vault_tokens";
pub const INSURANCE_SEED: &[u8] = b"insurance";
pub const WITHDRAWAL_SEED: &[u8] = b"withdrawal";
pub const TEST_MINT_SEED: &[u8] = b"test_mint";
pub const CLAIM_SEED: &[u8] = b"claim";

pub const MAX_INSURANCE_BPS: u16 = 2_000; // hard ceiling 20%
/// A single harvest can pay at most this annual rate on the vault's assets, for the time since the last harvest.
pub const MAX_HARVEST_APR_BPS: u64 = 5_000; // 50% APR
/// The time a harvest can cover is capped, so a long pause (or the first harvest) cannot unlock a large payment.
pub const MAX_HARVEST_WINDOW_SECS: i64 = 7 * 24 * 3600;
pub const SECONDS_PER_YEAR: u64 = 365 * 24 * 3600;
pub const FAUCET_WHOLE_TOKENS: u64 = 10_000;
pub const FAUCET_COOLDOWN_SECS: i64 = 6 * 60 * 60;

#[program]
pub mod janus_vault {
    use super::*;

    /// One-time global setup. The signer becomes admin.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        keeper: Pubkey,
        insurance_fee_bps: u16,
    ) -> Result<()> {
        require!(insurance_fee_bps <= MAX_INSURANCE_BPS, JanusError::FeeTooHigh);
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.keeper = keeper;
        config.paused = false;
        config.insurance_fee_bps = insurance_fee_bps;
        config.vault_count = 0;
        config.bump = ctx.bumps.config;
        emit!(ConfigInitialized { admin: config.admin, keeper, insurance_fee_bps });
        Ok(())
    }

    /// Devnet helper: create a test stablecoin mint (e.g. "USDC", "USDT") controlled by the config PDA.
    pub fn create_test_mint(ctx: Context<CreateTestMint>, symbol: String, _decimals: u8) -> Result<()> {
        require!(!symbol.is_empty() && symbol.len() <= 10, JanusError::BadSymbol);
        emit!(TestMintCreated { mint: ctx.accounts.mint.key(), symbol });
        Ok(())
    }

    /// Admin: give a program-controlled mint (a test stablecoin or a vault share token) its
    /// Metaplex name, symbol and logo, so wallets can show it. The PDA that controls the mint
    /// signs: the config PDA for test mints, the vault PDA for share mints.
    pub fn set_token_metadata(ctx: Context<SetTokenMetadata>, name: String, symbol: String, uri: String) -> Result<()> {
        let mint_auth = ctx.accounts.mint.mint_authority;
        let config_key = ctx.accounts.config.key();
        let config_bump = [ctx.accounts.config.bump];
        let (asset_key, vault_bump);
        let seeds: Vec<&[u8]> = if mint_auth == anchor_lang::solana_program::program_option::COption::Some(config_key) {
            require_keys_eq!(ctx.accounts.authority.key(), config_key, JanusError::BadMintAuthority);
            vec![CONFIG_SEED, &config_bump]
        } else {
            let vault = ctx.accounts.vault.as_ref().ok_or(JanusError::BadMintAuthority)?;
            require!(mint_auth == anchor_lang::solana_program::program_option::COption::Some(vault.key()), JanusError::BadMintAuthority);
            require_keys_eq!(ctx.accounts.authority.key(), vault.key(), JanusError::BadMintAuthority);
            asset_key = vault.asset_mint;
            vault_bump = [vault.bump];
            vec![VAULT_SEED, asset_key.as_ref(), &vault_bump]
        };
        let signer: &[&[&[u8]]] = &[&seeds];
        create_metadata_accounts_v3(
            CpiContext::new_with_signer(
                ctx.accounts.token_metadata_program.to_account_info(),
                CreateMetadataAccountsV3 {
                    metadata: ctx.accounts.metadata.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    mint_authority: ctx.accounts.authority.to_account_info(),
                    payer: ctx.accounts.admin.to_account_info(),
                    update_authority: ctx.accounts.authority.to_account_info(),
                    system_program: ctx.accounts.system_program.to_account_info(),
                    rent: ctx.accounts.rent.to_account_info(),
                },
                signer,
            ),
            DataV2 { name, symbol, uri, seller_fee_basis_points: 0, creators: None, collection: None, uses: None },
            true,
            true,
            None,
        )?;
        Ok(())
    }

    /// Public devnet faucet: anyone can claim FAUCET_WHOLE_TOKENS of a test mint every 6 hours.
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &mut ctx.accounts.claim;
        if claim.last_claim != 0 {
            require!(
                now >= claim.last_claim.saturating_add(FAUCET_COOLDOWN_SECS),
                JanusError::FaucetCooldown
            );
        }
        claim.user = ctx.accounts.user.key();
        claim.mint = ctx.accounts.mint.key();
        claim.last_claim = now;
        claim.bump = ctx.bumps.claim;

        let amount = FAUCET_WHOLE_TOKENS
            .checked_mul(10u64.pow(ctx.accounts.mint.decimals as u32))
            .ok_or(JanusError::MathOverflow)?;
        let seeds: &[&[u8]] = &[CONFIG_SEED, &[ctx.accounts.config.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.user_token.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        emit!(FaucetClaimed { user: claim.user, mint: claim.mint, amount, timestamp: now });
        Ok(())
    }

    /// Devnet helper: admin mints test tokens (used to fund the keeper's yield wallet).
    pub fn admin_mint(ctx: Context<AdminMint>, amount: u64) -> Result<()> {
        let seeds: &[&[u8]] = &[CONFIG_SEED, &[ctx.accounts.config.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.destination.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        Ok(())
    }

    /// Create a vault for an asset mint (one vault per mint).
    pub fn initialize_vault(
        ctx: Context<InitializeVault>,
        vault_cap: u64,
        withdrawal_delay: i64,
        estimated_apy_bps: u16,
    ) -> Result<()> {
        require!(withdrawal_delay >= 0, JanusError::BadParam);
        let vault = &mut ctx.accounts.vault;
        vault.asset_mint = ctx.accounts.asset_mint.key();
        vault.share_mint = ctx.accounts.share_mint.key();
        vault.vault_tokens = ctx.accounts.vault_tokens.key();
        vault.insurance_tokens = ctx.accounts.insurance_tokens.key();
        vault.total_assets = 0;
        vault.pending_withdrawals = 0;
        vault.total_yield = 0;
        vault.total_insurance = 0;
        vault.vault_cap = vault_cap;
        vault.withdrawal_delay = withdrawal_delay;
        vault.estimated_apy_bps = estimated_apy_bps;
        vault.next_request_id = 0;
        vault.harvest_count = 0;
        vault.last_harvest = 0;
        vault.decimals = ctx.accounts.asset_mint.decimals;
        vault.bump = ctx.bumps.vault;
        vault.share_bump = ctx.bumps.share_mint;
        vault.tokens_bump = ctx.bumps.vault_tokens;
        vault.insurance_bump = ctx.bumps.insurance_tokens;
        ctx.accounts.config.vault_count = ctx.accounts.config.vault_count.saturating_add(1);
        emit!(VaultInitialized {
            vault: vault.key(),
            asset_mint: vault.asset_mint,
            share_mint: vault.share_mint,
        });
        Ok(())
    }

    /// Deposit `amount` of the asset, receive shares at the current share price.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(!ctx.accounts.config.paused, JanusError::Paused);
        require!(amount > 0, JanusError::ZeroAmount);
        let vault = &ctx.accounts.vault;
        let new_total = vault.total_assets.checked_add(amount).ok_or(JanusError::MathOverflow)?;
        require!(new_total <= vault.vault_cap, JanusError::CapExceeded);

        let supply = ctx.accounts.share_mint.supply;
        let shares = if supply == 0 || vault.total_assets == 0 {
            amount
        } else {
            mul_div(amount, supply, vault.total_assets)?
        };
        require!(shares > 0, JanusError::ZeroAmount);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_asset.to_account_info(),
                    to: ctx.accounts.vault_tokens.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;

        let asset_key = vault.asset_mint;
        let seeds: &[&[u8]] = &[VAULT_SEED, asset_key.as_ref(), &[vault.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_shares.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            shares,
        )?;

        let vault = &mut ctx.accounts.vault;
        vault.total_assets = new_total;
        emit!(Deposited {
            vault: vault.key(),
            user: ctx.accounts.user.key(),
            assets: amount,
            shares,
            total_assets: vault.total_assets,
            timestamp: Clock::get()?.unix_timestamp,
        });
        Ok(())
    }

    /// Burn shares and queue the matching assets. Claimable after `withdrawal_delay`.
    pub fn request_withdrawal(ctx: Context<RequestWithdrawal>, shares: u64) -> Result<()> {
        require!(shares > 0, JanusError::ZeroAmount);
        require!(ctx.accounts.user_shares.amount >= shares, JanusError::InsufficientShares);
        let supply = ctx.accounts.share_mint.supply;
        let vault = &ctx.accounts.vault;
        let assets = mul_div(shares, vault.total_assets, supply)?;
        require!(assets > 0, JanusError::ZeroAmount);

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.user_shares.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let vault = &mut ctx.accounts.vault;
        let request_id = vault.next_request_id;
        vault.next_request_id = request_id.checked_add(1).ok_or(JanusError::MathOverflow)?;
        vault.total_assets = vault.total_assets.checked_sub(assets).ok_or(JanusError::MathOverflow)?;
        vault.pending_withdrawals =
            vault.pending_withdrawals.checked_add(assets).ok_or(JanusError::MathOverflow)?;

        let req = &mut ctx.accounts.request;
        req.vault = vault.key();
        req.user = ctx.accounts.user.key();
        req.id = request_id;
        req.shares = shares;
        req.assets = assets;
        req.request_time = now;
        req.unlock_time = now.saturating_add(vault.withdrawal_delay);
        req.completed = false;
        req.bump = ctx.bumps.request;

        emit!(WithdrawalRequested {
            vault: req.vault,
            user: req.user,
            request_id,
            shares,
            assets,
            unlock_time: req.unlock_time,
        });
        Ok(())
    }

    /// Pay out a matured withdrawal request.
    pub fn complete_withdrawal(ctx: Context<CompleteWithdrawal>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let req = &ctx.accounts.request;
        require!(!req.completed, JanusError::AlreadyCompleted);
        require!(now >= req.unlock_time, JanusError::DelayNotMet);
        let assets = req.assets;

        let vault = &ctx.accounts.vault;
        let asset_key = vault.asset_mint;
        let seeds: &[&[u8]] = &[VAULT_SEED, asset_key.as_ref(), &[vault.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault_tokens.to_account_info(),
                    to: ctx.accounts.user_asset.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            assets,
        )?;

        let vault = &mut ctx.accounts.vault;
        vault.pending_withdrawals =
            vault.pending_withdrawals.checked_sub(assets).ok_or(JanusError::MathOverflow)?;
        let req = &mut ctx.accounts.request;
        req.completed = true;
        emit!(WithdrawalCompleted {
            vault: vault.key(),
            user: req.user,
            request_id: req.id,
            assets,
            timestamp: now,
        });
        Ok(())
    }

    /// Keeper deposits realised arbitrage yield. A cut goes to the insurance fund, the rest raises share price.
    pub fn harvest_yield(ctx: Context<HarvestYield>, amount: u64, spread_bps: u32, route: String) -> Result<()> {
        let config = &ctx.accounts.config;
        let signer = ctx.accounts.keeper.key();
        require!(signer == config.keeper || signer == config.admin, JanusError::NotKeeper);
        require!(!config.paused, JanusError::Paused);
        require!(amount > 0, JanusError::ZeroAmount);
        require!(route.len() <= 64, JanusError::BadParam);

        // On-chain cap: the keeper cannot pay more than MAX_HARVEST_APR_BPS on the vault's assets
        // for the time since the last harvest (at most MAX_HARVEST_WINDOW_SECS).
        let now = Clock::get()?.unix_timestamp;
        let cap = harvest_cap(ctx.accounts.vault.total_assets, now.saturating_sub(ctx.accounts.vault.last_harvest))?;
        require!(amount <= cap, JanusError::HarvestTooLarge);

        let fee = mul_div(amount, config.insurance_fee_bps as u64, 10_000)?;
        let to_vault = amount.checked_sub(fee).ok_or(JanusError::MathOverflow)?;

        if to_vault > 0 {
            token::transfer(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.keeper_asset.to_account_info(),
                        to: ctx.accounts.vault_tokens.to_account_info(),
                        authority: ctx.accounts.keeper.to_account_info(),
                    },
                ),
                to_vault,
            )?;
        }
        if fee > 0 {
            token::transfer(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.keeper_asset.to_account_info(),
                        to: ctx.accounts.insurance_tokens.to_account_info(),
                        authority: ctx.accounts.keeper.to_account_info(),
                    },
                ),
                fee,
            )?;
        }

        let vault = &mut ctx.accounts.vault;
        vault.total_assets = vault.total_assets.checked_add(to_vault).ok_or(JanusError::MathOverflow)?;
        vault.total_yield = vault.total_yield.checked_add(amount).ok_or(JanusError::MathOverflow)?;
        vault.total_insurance = vault.total_insurance.checked_add(fee).ok_or(JanusError::MathOverflow)?;
        vault.harvest_count = vault.harvest_count.saturating_add(1);
        vault.last_harvest = now;

        emit!(YieldHarvested {
            vault: vault.key(),
            keeper: signer,
            amount,
            insurance_fee: fee,
            total_assets: vault.total_assets,
            spread_bps,
            route,
            timestamp: now,
        });
        Ok(())
    }

    pub fn set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
        ctx.accounts.config.paused = paused;
        emit!(AdminAction { action: if paused { "Paused".into() } else { "Unpaused".into() }, actor: ctx.accounts.admin.key(), value: paused as u64 });
        Ok(())
    }

    pub fn set_keeper(ctx: Context<AdminOnly>, keeper: Pubkey) -> Result<()> {
        ctx.accounts.config.keeper = keeper;
        emit!(AdminAction { action: "KeeperUpdated".into(), actor: ctx.accounts.admin.key(), value: 0 });
        Ok(())
    }

    pub fn set_insurance_fee(ctx: Context<AdminOnly>, insurance_fee_bps: u16) -> Result<()> {
        require!(insurance_fee_bps <= MAX_INSURANCE_BPS, JanusError::FeeTooHigh);
        ctx.accounts.config.insurance_fee_bps = insurance_fee_bps;
        emit!(AdminAction { action: "InsuranceFeeUpdated".into(), actor: ctx.accounts.admin.key(), value: insurance_fee_bps as u64 });
        Ok(())
    }

    /// Hand admin over, e.g. to a Squads multisig vault address.
    pub fn transfer_admin(ctx: Context<AdminOnly>, new_admin: Pubkey) -> Result<()> {
        ctx.accounts.config.admin = new_admin;
        emit!(AdminAction { action: "AdminTransferred".into(), actor: ctx.accounts.admin.key(), value: 0 });
        Ok(())
    }

    pub fn update_vault(
        ctx: Context<UpdateVault>,
        vault_cap: Option<u64>,
        withdrawal_delay: Option<i64>,
        estimated_apy_bps: Option<u16>,
    ) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        if let Some(cap) = vault_cap {
            vault.vault_cap = cap;
        }
        if let Some(delay) = withdrawal_delay {
            require!(delay >= 0, JanusError::BadParam);
            vault.withdrawal_delay = delay;
        }
        if let Some(apy) = estimated_apy_bps {
            vault.estimated_apy_bps = apy;
        }
        emit!(AdminAction { action: "VaultUpdated".into(), actor: ctx.accounts.admin.key(), value: vault.vault_cap });
        Ok(())
    }
}

/// Largest harvest allowed for a vault holding `total_assets` after `elapsed` seconds.
fn harvest_cap(total_assets: u64, elapsed: i64) -> Result<u64> {
    let secs = elapsed.clamp(0, MAX_HARVEST_WINDOW_SECS) as u128;
    let r = (total_assets as u128)
        .checked_mul(MAX_HARVEST_APR_BPS as u128)
        .and_then(|x| x.checked_mul(secs))
        .ok_or(JanusError::MathOverflow)?
        / (10_000u128 * SECONDS_PER_YEAR as u128);
    u64::try_from(r).map_err(|_| error!(JanusError::MathOverflow))
}

fn mul_div(a: u64, b: u64, c: u64) -> Result<u64> {
    require!(c > 0, JanusError::MathOverflow);
    let r = (a as u128)
        .checked_mul(b as u128)
        .ok_or(JanusError::MathOverflow)?
        .checked_div(c as u128)
        .ok_or(JanusError::MathOverflow)?;
    u64::try_from(r).map_err(|_| error!(JanusError::MathOverflow))
}

// ───────────────────────────── Accounts ─────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub paused: bool,
    pub insurance_fee_bps: u16,
    pub vault_count: u16,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub asset_mint: Pubkey,
    pub share_mint: Pubkey,
    pub vault_tokens: Pubkey,
    pub insurance_tokens: Pubkey,
    /// Assets backing outstanding shares (excludes queued withdrawals and insurance).
    pub total_assets: u64,
    /// Assets owed to queued withdrawal requests.
    pub pending_withdrawals: u64,
    pub total_yield: u64,
    pub total_insurance: u64,
    pub vault_cap: u64,
    pub withdrawal_delay: i64,
    pub estimated_apy_bps: u16,
    pub next_request_id: u64,
    pub harvest_count: u64,
    pub last_harvest: i64,
    pub decimals: u8,
    pub bump: u8,
    pub share_bump: u8,
    pub tokens_bump: u8,
    pub insurance_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct WithdrawalRequest {
    pub vault: Pubkey,
    pub user: Pubkey,
    pub id: u64,
    pub shares: u64,
    pub assets: u64,
    pub request_time: i64,
    pub unlock_time: i64,
    pub completed: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct FaucetClaim {
    pub user: Pubkey,
    pub mint: Pubkey,
    pub last_claim: i64,
    pub bump: u8,
}

// ───────────────────────────── Contexts ─────────────────────────────

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(symbol: String, decimals: u8)]
pub struct CreateTestMint<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        seeds = [TEST_MINT_SEED, symbol.as_bytes()],
        bump,
        mint::decimals = decimals,
        mint::authority = config,
    )]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, mint::authority = config)]
    pub mint: Account<'info, Mint>,
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = mint,
        associated_token::authority = user,
    )]
    pub user_token: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + FaucetClaim::INIT_SPACE,
        seeds = [CLAIM_SEED, mint.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub claim: Account<'info, FaucetClaim>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminMint<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, mint::authority = config)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
    pub asset_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = admin,
        space = 8 + Vault::INIT_SPACE,
        seeds = [VAULT_SEED, asset_mint.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, Vault>,
    #[account(
        init,
        payer = admin,
        seeds = [SHARES_SEED, vault.key().as_ref()],
        bump,
        mint::decimals = asset_mint.decimals,
        mint::authority = vault,
    )]
    pub share_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = admin,
        seeds = [VAULT_TOKENS_SEED, vault.key().as_ref()],
        bump,
        token::mint = asset_mint,
        token::authority = vault,
    )]
    pub vault_tokens: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = admin,
        seeds = [INSURANCE_SEED, vault.key().as_ref()],
        bump,
        token::mint = asset_mint,
        token::authority = vault,
    )]
    pub insurance_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [VAULT_SEED, asset_mint.key().as_ref()],
        bump = vault.bump,
        has_one = asset_mint,
        has_one = share_mint,
        has_one = vault_tokens,
    )]
    pub vault: Account<'info, Vault>,
    pub asset_mint: Account<'info, Mint>,
    #[account(mut)]
    pub share_mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault_tokens: Account<'info, TokenAccount>,
    #[account(mut, token::mint = asset_mint, token::authority = user)]
    pub user_asset: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = share_mint,
        associated_token::authority = user,
    )]
    pub user_shares: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RequestWithdrawal<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.asset_mint.as_ref()],
        bump = vault.bump,
        has_one = share_mint,
    )]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub share_mint: Account<'info, Mint>,
    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_shares: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = user,
        space = 8 + WithdrawalRequest::INIT_SPACE,
        seeds = [WITHDRAWAL_SEED, vault.key().as_ref(), &vault.next_request_id.to_le_bytes()],
        bump,
    )]
    pub request: Account<'info, WithdrawalRequest>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CompleteWithdrawal<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.asset_mint.as_ref()],
        bump = vault.bump,
        has_one = vault_tokens,
    )]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub vault_tokens: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [WITHDRAWAL_SEED, vault.key().as_ref(), &request.id.to_le_bytes()],
        bump = request.bump,
        has_one = vault,
        has_one = user @ JanusError::NotYourRequest,
    )]
    pub request: Account<'info, WithdrawalRequest>,
    #[account(address = vault.asset_mint)]
    pub asset_mint: Account<'info, Mint>,
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = asset_mint,
        associated_token::authority = user,
    )]
    pub user_asset: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct HarvestYield<'info> {
    pub keeper: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [VAULT_SEED, vault.asset_mint.as_ref()],
        bump = vault.bump,
        has_one = vault_tokens,
        has_one = insurance_tokens,
    )]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub vault_tokens: Account<'info, TokenAccount>,
    #[account(mut)]
    pub insurance_tokens: Account<'info, TokenAccount>,
    #[account(mut, token::mint = vault.asset_mint, token::authority = keeper)]
    pub keeper_asset: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SetTokenMetadata<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(seeds = [VAULT_SEED, vault.asset_mint.as_ref()], bump = vault.bump)]
    pub vault: Option<Account<'info, Vault>>,
    pub mint: Account<'info, Mint>,
    /// CHECK: must be the PDA that is the mint authority (config or vault); checked in the handler.
    pub authority: UncheckedAccount<'info>,
    /// CHECK: the Metaplex metadata PDA for this mint; the token metadata program checks the derivation.
    #[account(mut)]
    pub metadata: UncheckedAccount<'info>,
    pub token_metadata_program: Program<'info, Metadata>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct UpdateVault<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ JanusError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [VAULT_SEED, vault.asset_mint.as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
}

// ───────────────────────────── Events ─────────────────────────────

#[event]
pub struct ConfigInitialized { pub admin: Pubkey, pub keeper: Pubkey, pub insurance_fee_bps: u16 }
#[event]
pub struct TestMintCreated { pub mint: Pubkey, pub symbol: String }
#[event]
pub struct FaucetClaimed { pub user: Pubkey, pub mint: Pubkey, pub amount: u64, pub timestamp: i64 }
#[event]
pub struct VaultInitialized { pub vault: Pubkey, pub asset_mint: Pubkey, pub share_mint: Pubkey }
#[event]
pub struct Deposited { pub vault: Pubkey, pub user: Pubkey, pub assets: u64, pub shares: u64, pub total_assets: u64, pub timestamp: i64 }
#[event]
pub struct WithdrawalRequested { pub vault: Pubkey, pub user: Pubkey, pub request_id: u64, pub shares: u64, pub assets: u64, pub unlock_time: i64 }
#[event]
pub struct WithdrawalCompleted { pub vault: Pubkey, pub user: Pubkey, pub request_id: u64, pub assets: u64, pub timestamp: i64 }
#[event]
pub struct YieldHarvested { pub vault: Pubkey, pub keeper: Pubkey, pub amount: u64, pub insurance_fee: u64, pub total_assets: u64, pub spread_bps: u32, pub route: String, pub timestamp: i64 }
#[event]
pub struct AdminAction { pub action: String, pub actor: Pubkey, pub value: u64 }

// ───────────────────────────── Errors ─────────────────────────────

#[error_code]
pub enum JanusError {
    #[msg("Vault is paused")]
    Paused,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Vault cap exceeded")]
    CapExceeded,
    #[msg("Not enough shares")]
    InsufficientShares,
    #[msg("Withdrawal already completed")]
    AlreadyCompleted,
    #[msg("Withdrawal delay not met yet")]
    DelayNotMet,
    #[msg("Not your withdrawal request")]
    NotYourRequest,
    #[msg("Only the keeper or admin can harvest")]
    NotKeeper,
    #[msg("Only the admin can do this")]
    NotAdmin,
    #[msg("Insurance fee above 20%")]
    FeeTooHigh,
    #[msg("Faucet cooldown: try again later")]
    FaucetCooldown,
    #[msg("Symbol must be 1-10 characters")]
    BadSymbol,
    #[msg("Invalid parameter")]
    BadParam,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Mint is not controlled by this program's config or vault")]
    BadMintAuthority,
    #[msg("Harvest above the on-chain cap: 50% APR on vault assets since the last harvest, at most 7 days")]
    HarvestTooLarge,
}
