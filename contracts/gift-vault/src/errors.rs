use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    VaultNotFound = 1,
    VaultPaused = 2,
    InvalidConfig = 3,
    InvalidDayIndex = 4,
    DayLocked = 5,
    DayAlreadyClaimed = 6,
    InvalidAmount = 7,
    ExceedsDailyLimit = 8,
    InsufficientBalance = 9,
    MerchantNotWhitelisted = 10,
    RequestAlreadyUsed = 11,
    ArithmeticOverflow = 12,
    InvalidFeeBps = 13,
}
