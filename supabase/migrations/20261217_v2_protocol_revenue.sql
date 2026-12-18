-- Optional v2 Protocol Revenue & Multi-Asset SAC analytics columns.
-- Safe to run on existing Supabase projects; existing queries remain backward-compatible.

ALTER TABLE public.vaults_metadata
  ADD COLUMN IF NOT EXISTS vault_profile TEXT DEFAULT 'gift',
  ADD COLUMN IF NOT EXISTS asset_symbol TEXT DEFAULT 'XLM',
  ADD COLUMN IF NOT EXISTS fee_bps INT DEFAULT 100,
  ADD COLUMN IF NOT EXISTS treasury_address TEXT;

ALTER TABLE public.unlocked_days
  ADD COLUMN IF NOT EXISTS gross_amount_stroops TEXT,
  ADD COLUMN IF NOT EXISTS merchant_amount_stroops TEXT,
  ADD COLUMN IF NOT EXISTS fee_amount_stroops TEXT,
  ADD COLUMN IF NOT EXISTS treasury_address TEXT,
  ADD COLUMN IF NOT EXISTS asset_symbol TEXT DEFAULT 'XLM';
