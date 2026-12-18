use soroban_sdk::{contracttype, Address, BytesN, Vec};

pub const SECONDS_PER_DAY: u64 = 86_400;
pub const MAX_DAYS: u32 = 32;
pub const MAX_WHITELIST_LEN: u32 = 32;
pub const MAX_FEE_BPS: u32 = 500;
pub const BPS_DENOMINATOR: i128 = 10_000;

pub const DAY_IN_LEDGERS: u32 = 17_280;
pub const INSTANCE_LIFETIME_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
pub const INSTANCE_BUMP_AMOUNT: u32 = 120 * DAY_IN_LEDGERS;
pub const PERSISTENT_LIFETIME_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
pub const PERSISTENT_BUMP_AMOUNT: u32 = 120 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    NextVaultId,
    Vault(u64),
    UsedRequest(u64, BytesN<32>),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Vault {
    pub owner: Address,
    pub agent: Address,
    pub token: Address,
    pub daily_limit: i128,
    pub remaining_balance: i128,
    pub total_days: u32,
    pub start_timestamp: u64,
    pub claimed_mask: u32,
    pub whitelist: Vec<Address>,
    pub paused: bool,
    pub treasury: Address,
    pub fee_bps: u32,
}
