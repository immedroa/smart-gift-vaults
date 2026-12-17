-- Smart Gift Vaults — Supabase PostgreSQL Schema
-- Run this script in the Supabase SQL Editor before deploying to production.

CREATE TABLE IF NOT EXISTS public.vaults_metadata (
  vault_id BIGINT PRIMARY KEY,
  title TEXT NOT NULL,
  occasion TEXT NOT NULL DEFAULT 'Advent Calendar',
  sender_name TEXT,
  recipient_name TEXT,
  preferences TEXT,
  owner_address TEXT NOT NULL,
  create_tx_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_requests (
  request_id TEXT PRIMARY KEY,
  vault_id BIGINT NOT NULL,
  day_index INT NOT NULL,
  merchant_slug TEXT NOT NULL,
  merchant_address TEXT NOT NULL,
  amount_stroops TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'consumed')),
  tx_hash TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_vault_id
  ON public.payment_requests (vault_id);

CREATE TABLE IF NOT EXISTS public.unlocked_days (
  vault_id BIGINT NOT NULL,
  day_index INT NOT NULL,
  merchant_slug TEXT NOT NULL,
  amount_stroops TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  request_id TEXT NOT NULL,
  agent_reasoning TEXT,
  surprise_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (vault_id, day_index)
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id BIGINT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved', 'blocked')),
  error_code INT,
  error_name TEXT,
  raw_error TEXT,
  tx_hash TEXT,
  merchant_slug TEXT,
  amount_stroops TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_vault_id_created_at
  ON public.audit_logs (vault_id, created_at DESC);

-- Enable Row Level Security (server accesses tables with SUPABASE_SERVICE_ROLE_KEY)
ALTER TABLE public.vaults_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unlocked_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Explicit grants for service_role (useful on fresh Supabase projects with auto-grants disabled)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
