import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '../utilidades/logger';

// Sanitização da URL base removendo /rest/v1 caso informado na cópia
const rawUrl = (
  import.meta.env.VITE_SUPABASE_URL ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
  ''
).trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

export const supabaseUrl = rawUrl;

export const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  ''
).trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('placeholder') &&
  !supabaseUrl.includes('sua-url') &&
  !supabaseAnonKey.includes('placeholder') &&
  !supabaseAnonKey.includes('sua-chave') &&
  !supabaseAnonKey.includes('sua-anon-key') &&
  supabaseAnonKey.length > 20
);

export function getSupabaseProjectRef(): string | null {
  if (!supabaseUrl) return null;
  try {
    const host = new URL(supabaseUrl).hostname;
    const match = host.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function getSupabaseProvidersDashboardUrl(): string {
  const projectRef = getSupabaseProjectRef();
  if (projectRef) {
    return `https://supabase.com/dashboard/project/${projectRef}/auth/providers`;
  }
  return 'https://supabase.com/dashboard';
}

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

/**
 * Obtém a instância singleton do cliente Supabase de forma sob demanda (Dynamic Import).
 * Usa `clientPromise` para evitar race conditions e múltiplas instâncias de GoTrueClient
 * quando chamado simultaneamente na inicialização ou no retorno OAuth.
 */
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (cachedClient) {
    return cachedClient;
  }

  if (clientPromise) {
    return clientPromise;
  }

  clientPromise = (async () => {
    try {
      const { createClient } = await import('@supabase/supabase-js');
      cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          flowType: 'implicit',
          detectSessionInUrl: true,
          persistSession: true,
          autoRefreshToken: true,
        },
      });
      logger.debug('Supabase', 'Cliente singleton inicializado (OAuth SPA + detectSessionInUrl).');
      return cachedClient;
    } catch (error: unknown) {
      logger.error('Supabase', 'Falha ao inicializar o cliente Supabase.', error);
      clientPromise = null;
      return null;
    }
  })();

  return clientPromise;
}

// Supabase SQL Schema setup guide script com isolamento, validação server-side (CHECK) e segurança RLS
export const SUPABASE_SQL_SCHEMA = `
-- Execute este script no SQL Editor do seu projeto Supabase:
-- Habilita segurança multi-usuário com Row Level Security (RLS), validação server-side (CHECK) e auditoria

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 300),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0 AND amount <= 1000000000),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category TEXT NOT NULL CHECK (char_length(trim(category)) BETWEEN 1 AND 120),
  date TEXT NOT NULL CHECK (date ~ '^\\d{4}-\\d{2}-\\d{2}'),
  wallet_id TEXT,
  is_recurring BOOLEAN DEFAULT FALSE,
  recurrence_config JSONB,
  contract_id TEXT,
  installment_number INT CHECK (installment_number IS NULL OR installment_number >= 1),
  total_installments INT CHECK (total_installments IS NULL OR total_installments BETWEEN 1 AND 600),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  type TEXT NOT NULL CHECK (type IN ('checking', 'savings', 'credit', 'investment', 'cash')),
  balance NUMERIC(14, 2) NOT NULL CHECK (balance BETWEEN -1000000000 AND 1000000000),
  credit_limit NUMERIC(14, 2) CHECK (credit_limit IS NULL OR credit_limit >= 0),
  color TEXT,
  icon TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  target_amount NUMERIC(14, 2) NOT NULL CHECK (target_amount > 0 AND target_amount <= 1000000000),
  current_amount NUMERIC(14, 2) NOT NULL CHECK (current_amount >= 0 AND current_amount <= 1000000000),
  deadline TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS debt_contracts (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount > 0 AND total_amount <= 1000000000),
  installment_amount NUMERIC(14, 2) NOT NULL CHECK (installment_amount > 0 AND installment_amount <= 1000000000),
  total_installments INT NOT NULL CHECK (total_installments BETWEEN 1 AND 600),
  start_date TEXT NOT NULL,
  wallet_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  event_type TEXT NOT NULL CHECK (char_length(trim(event_type)) BETWEEN 1 AND 80),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 500),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Índices para performance das políticas RLS
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON goals(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_contracts_user_id ON debt_contracts(user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_user_id ON security_audit_logs(user_id);

-- Habilita Row Level Security (RLS) em todas as tabelas
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE debt_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_audit_logs ENABLE ROW LEVEL SECURITY;

-- Políticas de isolamento estrito: cada usuário acessa apenas seus próprios dados
CREATE POLICY "Transações isoladas por usuário" ON transactions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Carteiras isoladas por usuário" ON wallets FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Metas isoladas por usuário" ON goals FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Contratos de dívida isolados por usuário" ON debt_contracts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Logs de segurança: usuário grava/lê seus eventos; apenas admin (app_metadata.role = 'admin') audita todos
CREATE POLICY "Usuário registra seus eventos de auditoria" ON security_audit_logs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Usuário lê seus logs ou admin lê todos" ON security_audit_logs FOR SELECT USING (
  auth.uid() = user_id
  OR (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);
`;
