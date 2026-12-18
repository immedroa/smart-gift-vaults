use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultCreated {
    #[topic]
    pub vault_id: u64,
    pub owner: Address,
    pub agent: Address,
    pub initial_deposit: i128,
    pub daily_limit: i128,
    pub total_days: u32,
    pub start_timestamp: u64,
    pub treasury: Address,
    pub fee_bps: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DayUnlocked {
    #[topic]
    pub vault_id: u64,
    pub day_index: u32,
    pub token: Address,
    pub merchant: Address,
    pub treasury: Address,
    pub gross_amount: i128,
    pub merchant_amount: i128,
    pub fee_amount: i128,
    pub request_id: BytesN<32>,
    pub remaining_balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WhitelistUpdated {
    #[topic]
    pub vault_id: u64,
    pub whitelist_len: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultWithdrawn {
    #[topic]
    pub vault_id: u64,
    pub owner: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultPauseUpdated {
    #[topic]
    pub vault_id: u64,
    pub paused: bool,
}
