#![no_std]

mod errors;
mod events;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, token, Address, BytesN, Env, Vec};

pub use crate::errors::VaultError;
pub use crate::events::{
    DayUnlocked, VaultCreated, VaultPauseUpdated, VaultWithdrawn, WhitelistUpdated,
};
pub use crate::types::{
    DataKey, Vault, BPS_DENOMINATOR, INSTANCE_BUMP_AMOUNT, INSTANCE_LIFETIME_THRESHOLD, MAX_DAYS,
    MAX_FEE_BPS, MAX_WHITELIST_LEN, PERSISTENT_BUMP_AMOUNT, PERSISTENT_LIFETIME_THRESHOLD,
    SECONDS_PER_DAY,
};

fn extend_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn extend_persistent_ttl(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
}

fn load_vault(env: &Env, vault_id: u64) -> Result<Vault, VaultError> {
    let key = DataKey::Vault(vault_id);
    env.storage()
        .persistent()
        .get::<DataKey, Vault>(&key)
        .ok_or(VaultError::VaultNotFound)
}

#[contract]
pub struct GiftVaultContract;

#[contractimpl]
impl GiftVaultContract {
    #[allow(clippy::too_many_arguments)]
    pub fn create_vault(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
        initial_deposit: i128,
        daily_limit: i128,
        total_days: u32,
        start_timestamp: u64,
        whitelist: Vec<Address>,
        treasury: Address,
        fee_bps: u32,
    ) -> Result<u64, VaultError> {
        owner.require_auth();

        if fee_bps > MAX_FEE_BPS {
            return Err(VaultError::InvalidFeeBps);
        }

        if initial_deposit <= 0
            || daily_limit <= 0
            || daily_limit > initial_deposit
            || total_days < 1
            || total_days > MAX_DAYS
            || whitelist.is_empty()
            || whitelist.len() > MAX_WHITELIST_LEN
        {
            return Err(VaultError::InvalidConfig);
        }

        let vault_contract = env.current_contract_address();
        token::Client::new(&env, &token).transfer(&owner, &vault_contract, &initial_deposit);

        let vault_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextVaultId)
            .unwrap_or(1u64);

        let next_vault_id = vault_id
            .checked_add(1)
            .ok_or(VaultError::ArithmeticOverflow)?;
        env.storage()
            .instance()
            .set(&DataKey::NextVaultId, &next_vault_id);

        let vault = Vault {
            owner: owner.clone(),
            agent: agent.clone(),
            token,
            daily_limit,
            remaining_balance: initial_deposit,
            total_days,
            start_timestamp,
            claimed_mask: 0,
            whitelist,
            paused: false,
            treasury: treasury.clone(),
            fee_bps,
        };

        let vault_key = DataKey::Vault(vault_id);
        env.storage().persistent().set(&vault_key, &vault);

        extend_instance_ttl(&env);
        extend_persistent_ttl(&env, &vault_key);

        VaultCreated {
            vault_id,
            owner,
            agent,
            initial_deposit,
            daily_limit,
            total_days,
            start_timestamp,
            treasury,
            fee_bps,
        }
        .publish(&env);

        Ok(vault_id)
    }

    pub fn unlock_day_and_pay(
        env: Env,
        vault_id: u64,
        day_index: u32,
        merchant: Address,
        amount: i128,
        request_id: BytesN<32>,
    ) -> Result<(), VaultError> {
        let mut vault = load_vault(&env, vault_id)?;
        vault.agent.require_auth();

        if vault.paused {
            return Err(VaultError::VaultPaused);
        }

        if day_index >= vault.total_days {
            return Err(VaultError::InvalidDayIndex);
        }

        let now = env.ledger().timestamp();
        let elapsed = now
            .checked_sub(vault.start_timestamp)
            .ok_or(VaultError::DayLocked)?;
        if elapsed / SECONDS_PER_DAY < day_index as u64 {
            return Err(VaultError::DayLocked);
        }

        let day_bit = 1u32 << day_index;
        if (vault.claimed_mask & day_bit) != 0 {
            return Err(VaultError::DayAlreadyClaimed);
        }

        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        if amount > vault.daily_limit {
            return Err(VaultError::ExceedsDailyLimit);
        }
        if amount > vault.remaining_balance {
            return Err(VaultError::InsufficientBalance);
        }

        if !vault.whitelist.contains(&merchant) {
            return Err(VaultError::MerchantNotWhitelisted);
        }

        let req_key = DataKey::UsedRequest(vault_id, request_id.clone());
        if env.storage().persistent().has(&req_key) {
            return Err(VaultError::RequestAlreadyUsed);
        }

        let fee_amount = amount
            .checked_mul(vault.fee_bps as i128)
            .ok_or(VaultError::ArithmeticOverflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(VaultError::ArithmeticOverflow)?;
        let merchant_amount = amount
            .checked_sub(fee_amount)
            .ok_or(VaultError::ArithmeticOverflow)?;

        // Checks-Effects-Interactions: update state before external token transfers
        vault.remaining_balance = vault
            .remaining_balance
            .checked_sub(amount)
            .ok_or(VaultError::InsufficientBalance)?;
        vault.claimed_mask |= day_bit;

        let vault_key = DataKey::Vault(vault_id);
        env.storage().persistent().set(&vault_key, &vault);
        env.storage().persistent().set(&req_key, &true);

        extend_instance_ttl(&env);
        extend_persistent_ttl(&env, &vault_key);
        extend_persistent_ttl(&env, &req_key);

        let vault_contract = env.current_contract_address();
        let token_client = token::Client::new(&env, &vault.token);
        if merchant_amount > 0 {
            token_client.transfer(&vault_contract, &merchant, &merchant_amount);
        }
        if fee_amount > 0 {
            token_client.transfer(&vault_contract, &vault.treasury, &fee_amount);
        }

        DayUnlocked {
            vault_id,
            day_index,
            token: vault.token,
            merchant,
            treasury: vault.treasury,
            gross_amount: amount,
            merchant_amount,
            fee_amount,
            request_id,
            remaining_balance: vault.remaining_balance,
        }
        .publish(&env);

        Ok(())
    }

    pub fn set_paused(env: Env, vault_id: u64, paused: bool) -> Result<(), VaultError> {
        let mut vault = load_vault(&env, vault_id)?;
        vault.owner.require_auth();

        vault.paused = paused;
        let vault_key = DataKey::Vault(vault_id);
        env.storage().persistent().set(&vault_key, &vault);

        extend_instance_ttl(&env);
        extend_persistent_ttl(&env, &vault_key);

        VaultPauseUpdated { vault_id, paused }.publish(&env);

        Ok(())
    }

    pub fn update_whitelist(
        env: Env,
        vault_id: u64,
        whitelist: Vec<Address>,
    ) -> Result<(), VaultError> {
        let mut vault = load_vault(&env, vault_id)?;
        vault.owner.require_auth();

        if whitelist.is_empty() || whitelist.len() > MAX_WHITELIST_LEN {
            return Err(VaultError::InvalidConfig);
        }

        let whitelist_len = whitelist.len();
        vault.whitelist = whitelist;
        let vault_key = DataKey::Vault(vault_id);
        env.storage().persistent().set(&vault_key, &vault);

        extend_instance_ttl(&env);
        extend_persistent_ttl(&env, &vault_key);

        WhitelistUpdated {
            vault_id,
            whitelist_len,
        }
        .publish(&env);

        Ok(())
    }

    pub fn withdraw_remaining(env: Env, vault_id: u64) -> Result<i128, VaultError> {
        let mut vault = load_vault(&env, vault_id)?;
        vault.owner.require_auth();

        let amount = vault.remaining_balance;
        if amount <= 0 {
            return Err(VaultError::InsufficientBalance);
        }

        // Checks-Effects-Interactions: zero balance before transfer
        vault.remaining_balance = 0;
        let vault_key = DataKey::Vault(vault_id);
        env.storage().persistent().set(&vault_key, &vault);

        extend_instance_ttl(&env);
        extend_persistent_ttl(&env, &vault_key);

        let vault_contract = env.current_contract_address();
        token::Client::new(&env, &vault.token).transfer(&vault_contract, &vault.owner, &amount);

        VaultWithdrawn {
            vault_id,
            owner: vault.owner,
            amount,
        }
        .publish(&env);

        Ok(amount)
    }

    pub fn get_vault(env: Env, vault_id: u64) -> Result<Vault, VaultError> {
        load_vault(&env, vault_id)
    }

    pub fn is_day_claimed(env: Env, vault_id: u64, day_index: u32) -> Result<bool, VaultError> {
        let vault = load_vault(&env, vault_id)?;
        if day_index >= vault.total_days {
            return Err(VaultError::InvalidDayIndex);
        }
        Ok((vault.claimed_mask & (1u32 << day_index)) != 0)
    }
}
