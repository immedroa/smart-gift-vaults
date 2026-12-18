#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events, Ledger, MockAuth, MockAuthInvoke},
    token, vec, Address, BytesN, Env, FromVal, IntoVal, Map, Symbol, Val,
};

const XLM: i128 = 10_000_000;

struct TestEnv<'a> {
    env: Env,
    client: GiftVaultContractClient<'a>,
    contract_id: Address,
    token_id: Address,
    token_client: token::Client<'a>,
    token_admin: token::StellarAssetClient<'a>,
    owner: Address,
    agent: Address,
    merchant1: Address,
    merchant2: Address,
    treasury: Address,
    outsider: Address,
}

fn setup<'a>() -> TestEnv<'a> {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(GiftVaultContract, ());
    let client = GiftVaultContractClient::new(&env, &contract_id);

    let token_issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_issuer);
    let token_id = sac.address();
    let token_client = token::Client::new(&env, &token_id);
    let token_admin = token::StellarAssetClient::new(&env, &token_id);

    let owner = Address::generate(&env);
    let agent = Address::generate(&env);
    let merchant1 = Address::generate(&env);
    let merchant2 = Address::generate(&env);
    let treasury = Address::generate(&env);
    let outsider = Address::generate(&env);

    token_admin.mint(&owner, &(100 * XLM));
    env.ledger().set_timestamp(1_700_000_000);

    TestEnv {
        env,
        client,
        contract_id,
        token_id,
        token_client,
        token_admin,
        owner,
        agent,
        merchant1,
        merchant2,
        treasury,
        outsider,
    }
}

fn req_id(env: &Env, byte: u8) -> BytesN<32> {
    BytesN::from_array(env, &[byte; 32])
}

#[test]
fn test_1_create_vault_and_unlock_day_0() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone(), t.merchant2.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );
    assert_eq!(vault_id, 1);
    assert_eq!(t.token_client.balance(&t.owner), 80 * XLM);
    assert_eq!(t.token_client.balance(&t.contract_id), 20 * XLM);

    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(3 * XLM), &req_id(&t.env, 1));

    // Verify DayUnlocked event was emitted by our contract on this invocation
    let contract_events = t.env.events().all().filter_by_contract(&t.contract_id);
    assert_eq!(contract_events.events().len(), 1);

    let vault = t.client.get_vault(&vault_id);
    assert_eq!(vault.remaining_balance, 17 * XLM);
    assert_eq!(vault.claimed_mask, 1);
    assert!(t.client.is_day_claimed(&vault_id, &0));
    assert!(!t.client.is_day_claimed(&vault_id, &1));

    assert_eq!(t.token_client.balance(&t.merchant1), 3 * XLM);
    assert_eq!(t.token_client.balance(&t.contract_id), 17 * XLM);
}

#[test]
fn test_2_day_locked_and_unlocks_after_24h() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    // Day 1 at now == start_timestamp must fail with DayLocked
    let res = t.client.try_unlock_day_and_pay(
        &vault_id,
        &1,
        &t.merchant1,
        &(3 * XLM),
        &req_id(&t.env, 10),
    );
    assert_eq!(res, Err(Ok(VaultError::DayLocked)));

    // Advance ledger by 86,400 seconds (24h)
    t.env.ledger().set_timestamp(start + SECONDS_PER_DAY);

    t.client.unlock_day_and_pay(
        &vault_id,
        &1,
        &t.merchant1,
        &(3 * XLM),
        &req_id(&t.env, 10),
    );
    assert!(t.client.is_day_claimed(&vault_id, &1));
}

#[test]
fn test_3_day_already_claimed() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(2 * XLM), &req_id(&t.env, 1));

    let res = t.client.try_unlock_day_and_pay(
        &vault_id,
        &0,
        &t.merchant1,
        &(2 * XLM),
        &req_id(&t.env, 2),
    );
    assert_eq!(res, Err(Ok(VaultError::DayAlreadyClaimed)));
}

#[test]
fn test_4_invalid_day_index_and_invalid_config() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];
    let empty_whitelist: Vec<Address> = vec![&t.env];

    // total_days == 0
    assert_eq!(
        t.client.try_create_vault(
            &t.owner,
            &t.agent,
            &t.token_id,
            &(10 * XLM),
            &(5 * XLM),
            &0,
            &start,
            &whitelist,
            &t.treasury,
            &0,
        ),
        Err(Ok(VaultError::InvalidConfig))
    );

    // total_days == 33
    assert_eq!(
        t.client.try_create_vault(
            &t.owner,
            &t.agent,
            &t.token_id,
            &(10 * XLM),
            &(5 * XLM),
            &33,
            &start,
            &whitelist,
            &t.treasury,
            &0,
        ),
        Err(Ok(VaultError::InvalidConfig))
    );

    // empty whitelist
    assert_eq!(
        t.client.try_create_vault(
            &t.owner,
            &t.agent,
            &t.token_id,
            &(10 * XLM),
            &(5 * XLM),
            &5,
            &start,
            &empty_whitelist,
            &t.treasury,
            &0,
        ),
        Err(Ok(VaultError::InvalidConfig))
    );

    // daily_limit > initial_deposit
    assert_eq!(
        t.client.try_create_vault(
            &t.owner,
            &t.agent,
            &t.token_id,
            &(10 * XLM),
            &(11 * XLM),
            &5,
            &start,
            &whitelist,
            &t.treasury,
            &0,
        ),
        Err(Ok(VaultError::InvalidConfig))
    );

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(10 * XLM),
        &(5 * XLM),
        &5,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    // day_index >= total_days
    assert_eq!(
        t.client.try_unlock_day_and_pay(
            &vault_id,
            &5,
            &t.merchant1,
            &(2 * XLM),
            &req_id(&t.env, 3),
        ),
        Err(Ok(VaultError::InvalidDayIndex))
    );
}

#[test]
fn test_5_exceeds_daily_limit_and_invalid_amount() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    assert_eq!(
        t.client.try_unlock_day_and_pay(
            &vault_id,
            &0,
            &t.merchant1,
            &(6 * XLM),
            &req_id(&t.env, 4),
        ),
        Err(Ok(VaultError::ExceedsDailyLimit))
    );

    assert_eq!(
        t.client.try_unlock_day_and_pay(
            &vault_id,
            &0,
            &t.merchant1,
            &0,
            &req_id(&t.env, 5),
        ),
        Err(Ok(VaultError::InvalidAmount))
    );
}

#[test]
fn test_6_merchant_not_whitelisted() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    let res = t.client.try_unlock_day_and_pay(
        &vault_id,
        &0,
        &t.outsider,
        &(2 * XLM),
        &req_id(&t.env, 6),
    );
    assert_eq!(res, Err(Ok(VaultError::MerchantNotWhitelisted)));
}

#[test]
fn test_7_request_already_used() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    let same_req = req_id(&t.env, 77);
    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(2 * XLM), &same_req);

    // Advance to day 1 and reuse the same request_id
    t.env.ledger().set_timestamp(start + SECONDS_PER_DAY);
    let res = t.client.try_unlock_day_and_pay(
        &vault_id,
        &1,
        &t.merchant1,
        &(2 * XLM),
        &same_req,
    );
    assert_eq!(res, Err(Ok(VaultError::RequestAlreadyUsed)));
}

#[test]
fn test_8_pause_and_unpause_vault() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.client.set_paused(&vault_id, &true);
    assert_eq!(
        t.client.try_unlock_day_and_pay(
            &vault_id,
            &0,
            &t.merchant1,
            &(2 * XLM),
            &req_id(&t.env, 8),
        ),
        Err(Ok(VaultError::VaultPaused))
    );

    t.client.set_paused(&vault_id, &false);
    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(2 * XLM), &req_id(&t.env, 8));
    assert!(t.client.is_day_claimed(&vault_id, &0));
}

#[test]
fn test_9_multi_vault_balance_isolation() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let owner2 = Address::generate(&t.env);
    t.token_admin.mint(&owner2, &(50 * XLM));

    let vault1 = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );
    let vault2 = t.client.create_vault(
        &owner2,
        &t.agent,
        &t.token_id,
        &(30 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    // Spend 4 XLM from vault 1
    t.client
        .unlock_day_and_pay(&vault1, &0, &t.merchant1, &(4 * XLM), &req_id(&t.env, 9));

    // Owner 1 withdraws remaining (16 XLM)
    let withdrawn = t.client.withdraw_remaining(&vault1);
    assert_eq!(withdrawn, 16 * XLM);
    assert_eq!(t.client.get_vault(&vault1).remaining_balance, 0);

    // Vault 2 balance must remain untouched (30 XLM)
    assert_eq!(t.client.get_vault(&vault2).remaining_balance, 30 * XLM);
    assert_eq!(t.token_client.balance(&t.contract_id), 30 * XLM);
}

#[test]
#[should_panic]
fn test_10a_non_agent_cannot_unlock_day() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    let req = req_id(&t.env, 11);
    t.env.mock_auths(&[MockAuth {
        address: &t.outsider,
        invoke: &MockAuthInvoke {
            contract: &t.contract_id,
            fn_name: "unlock_day_and_pay",
            args: (vault_id, 0u32, t.merchant1.clone(), 2 * XLM, req.clone()).into_val(&t.env),
            sub_invokes: &[],
        },
    }]);

    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(2 * XLM), &req);
}

#[test]
#[should_panic]
fn test_10b_agent_cannot_withdraw_remaining() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.env.mock_auths(&[MockAuth {
        address: &t.agent,
        invoke: &MockAuthInvoke {
            contract: &t.contract_id,
            fn_name: "withdraw_remaining",
            args: (vault_id,).into_val(&t.env),
            sub_invokes: &[],
        },
    }]);

    t.client.withdraw_remaining(&vault_id);
}

#[test]
#[should_panic]
fn test_10c_agent_cannot_set_paused() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.env.mock_auths(&[MockAuth {
        address: &t.agent,
        invoke: &MockAuthInvoke {
            contract: &t.contract_id,
            fn_name: "set_paused",
            args: (vault_id, true).into_val(&t.env),
            sub_invokes: &[],
        },
    }]);

    t.client.set_paused(&vault_id, &true);
}

#[test]
fn test_11_whitelist_len_limit_and_update_event() {
    let t = setup();
    let start = t.env.ledger().timestamp();

    let mut too_many: Vec<Address> = vec![&t.env];
    for _ in 0..=MAX_WHITELIST_LEN {
        too_many.push_back(Address::generate(&t.env));
    }

    assert_eq!(
        t.client.try_create_vault(
            &t.owner,
            &t.agent,
            &t.token_id,
            &(20 * XLM),
            &(5 * XLM),
            &12,
            &start,
            &too_many,
            &t.treasury,
            &0,
        ),
        Err(Ok(VaultError::InvalidConfig))
    );

    let initial_wl = vec![&t.env, t.merchant1.clone()];
    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &initial_wl,
        &t.treasury,
        &0,
    );

    assert_eq!(
        t.client.try_update_whitelist(&vault_id, &too_many),
        Err(Ok(VaultError::InvalidConfig))
    );

    let updated_wl = vec![&t.env, t.merchant1.clone(), t.merchant2.clone()];
    t.client.update_whitelist(&vault_id, &updated_wl);

    let contract_events = t.env.events().all().filter_by_contract(&t.contract_id);
    assert_eq!(contract_events.events().len(), 1);
    let vault = t.client.get_vault(&vault_id);
    assert_eq!(vault.whitelist.len(), 2);
}

#[test]
fn test_12_day_unlocked_event_includes_token() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(3 * XLM), &req_id(&t.env, 99));

    let contract_events = t.env.events().all().filter_by_contract(&t.contract_id);
    assert_eq!(contract_events.events().len(), 1);
    let raw_ev = contract_events.events().get(0).unwrap();
    let soroban_sdk::xdr::ContractEventBody::V0(ref body) = raw_ev.body;
    let data: Map<Symbol, Val> = Map::from_val(&t.env, &body.data);
    let token_val = data.get(Symbol::new(&t.env, "token")).unwrap();
    let emitted_token = Address::from_val(&t.env, &token_val);
    assert_eq!(emitted_token, t.token_id);
}

#[test]
fn test_13_fee_split_100_bps_and_event_fields() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &100, // 1.00%
    );

    let gross = 3 * XLM; // 30_000_000 stroops
    let req = req_id(&t.env, 13);
    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &gross, &req);

    let contract_events = t.env.events().all().filter_by_contract(&t.contract_id);
    assert_eq!(contract_events.events().len(), 1);
    let raw_ev = contract_events.events().get(0).unwrap();

    // 1% of 30_000_000 = 300_000 stroops to treasury; 29_700_000 stroops to merchant
    assert_eq!(t.token_client.balance(&t.merchant1), 29_700_000);
    assert_eq!(t.token_client.balance(&t.treasury), 300_000);
    assert_eq!(t.token_client.balance(&t.contract_id), 17 * XLM);
    assert_eq!(t.client.get_vault(&vault_id).remaining_balance, 17 * XLM);

    let soroban_sdk::xdr::ContractEventBody::V0(ref body) = raw_ev.body;
    let data: Map<Symbol, Val> = Map::from_val(&t.env, &body.data);

    assert_eq!(
        i128::from_val(&t.env, &data.get(Symbol::new(&t.env, "gross_amount")).unwrap()),
        gross
    );
    assert_eq!(
        i128::from_val(&t.env, &data.get(Symbol::new(&t.env, "merchant_amount")).unwrap()),
        29_700_000
    );
    assert_eq!(
        i128::from_val(&t.env, &data.get(Symbol::new(&t.env, "fee_amount")).unwrap()),
        300_000
    );
    assert_eq!(
        Address::from_val(&t.env, &data.get(Symbol::new(&t.env, "treasury")).unwrap()),
        t.treasury
    );
    assert_eq!(
        Address::from_val(&t.env, &data.get(Symbol::new(&t.env, "token")).unwrap()),
        t.token_id
    );
    assert_eq!(
        Address::from_val(&t.env, &data.get(Symbol::new(&t.env, "merchant")).unwrap()),
        t.merchant1
    );
    assert_eq!(
        u32::from_val(&t.env, &data.get(Symbol::new(&t.env, "day_index")).unwrap()),
        0
    );
    assert_eq!(
        BytesN::<32>::from_val(&t.env, &data.get(Symbol::new(&t.env, "request_id")).unwrap()),
        req
    );
}

#[test]
fn test_14_zero_bps_fee_no_treasury_transfer() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &0,
    );

    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &(3 * XLM), &req_id(&t.env, 14));

    // Only 1 SAC token event (merchant transfer), no 0-amount treasury transfer
    let sac_events = t.env.events().all().filter_by_contract(&t.token_id);
    assert_eq!(sac_events.events().len(), 1);

    assert_eq!(t.token_client.balance(&t.merchant1), 3 * XLM);
    assert_eq!(t.token_client.balance(&t.treasury), 0);
}

#[test]
fn test_15_invalid_fee_bps_rejected() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let res = t.client.try_create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &501,
    );
    assert_eq!(res, Err(Ok(VaultError::InvalidFeeBps)));

    // Exact MAX_FEE_BPS (500 = 5.00%) must succeed
    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &MAX_FEE_BPS,
    );
    let vault = t.client.get_vault(&vault_id);
    assert_eq!(vault.fee_bps, 500);
    assert_eq!(vault.treasury, t.treasury);
}

#[test]
fn test_16_small_amount_rounding_invariant() {
    let t = setup();
    let start = t.env.ledger().timestamp();
    let whitelist = vec![&t.env, t.merchant1.clone()];

    let vault_id = t.client.create_vault(
        &t.owner,
        &t.agent,
        &t.token_id,
        &(20 * XLM),
        &(5 * XLM),
        &12,
        &start,
        &whitelist,
        &t.treasury,
        &100, // 1%
    );

    // Day 0: 1 stroop -> fee rounds down to 0, merchant gets 1
    t.client
        .unlock_day_and_pay(&vault_id, &0, &t.merchant1, &1, &req_id(&t.env, 161));
    assert_eq!(t.token_client.balance(&t.merchant1), 1);
    assert_eq!(t.token_client.balance(&t.treasury), 0);

    // Day 1: 99 stroops -> fee = (99 * 100) / 10_000 = 0, merchant gets 99
    t.env.ledger().set_timestamp(start + SECONDS_PER_DAY);
    t.client
        .unlock_day_and_pay(&vault_id, &1, &t.merchant1, &99, &req_id(&t.env, 162));
    assert_eq!(t.token_client.balance(&t.merchant1), 100);
    assert_eq!(t.token_client.balance(&t.treasury), 0);

    // Day 2: 100 stroops -> fee = 1, merchant gets 99; total invariant: 199 + 1 == 200
    t.env.ledger().set_timestamp(start + 2 * SECONDS_PER_DAY);
    t.client
        .unlock_day_and_pay(&vault_id, &2, &t.merchant1, &100, &req_id(&t.env, 163));
    assert_eq!(t.token_client.balance(&t.merchant1), 199);
    assert_eq!(t.token_client.balance(&t.treasury), 1);
    assert_eq!(
        t.client.get_vault(&vault_id).remaining_balance,
        20 * XLM - 200
    );
}
