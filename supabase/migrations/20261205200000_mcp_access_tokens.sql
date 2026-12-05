-- Servidor MCP do SIAGES, fase 1 (somente leitura).
--
-- Migration exclusivamente aditiva:
-- - mcp_access_tokens: tokens pessoais que o cliente MCP (Claude Code, Claude Desktop) envia como Bearer.
--   Só o hash SHA-256 é guardado; o token em texto aparece uma única vez, na criação.
-- - mcp_session_cache: sessão Supabase do dono do token, reaproveitada pela Edge Function `mcp`
--   para que as tools leiam com o JWT do próprio usuário (RLS ativa). Sem policies: só service role.
-- - mcp_audit_log: toda chamada de tool fica registrada.
-- Na fase 1 só o superadministrador cria tokens.

-- ---------------------------------------------------------------------------
-- Tokens pessoais
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mcp_access_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 80),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS mcp_access_tokens_user_idx ON public.mcp_access_tokens (user_id, created_at DESC);

ALTER TABLE public.mcp_access_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mcp_access_tokens_select_own ON public.mcp_access_tokens;
CREATE POLICY mcp_access_tokens_select_own ON public.mcp_access_tokens FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_superadmin_jwt());

-- O hash nunca sai para o navegador: o frontend só lê as colunas descritivas.
REVOKE ALL ON public.mcp_access_tokens FROM anon, authenticated;
GRANT SELECT (id, user_id, name, token_prefix, created_at, expires_at, last_used_at, revoked_at)
  ON public.mcp_access_tokens TO authenticated;

-- ---------------------------------------------------------------------------
-- Cache de sessão (somente service role)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mcp_session_cache (
  token_id uuid PRIMARY KEY REFERENCES public.mcp_access_tokens(id) ON DELETE CASCADE,
  access_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_session_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_session_cache FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mcp_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  token_id uuid REFERENCES public.mcp_access_tokens(id) ON DELETE SET NULL,
  method text NOT NULL,
  tool text,
  arguments jsonb NOT NULL DEFAULT '{}'::jsonb,
  ok boolean NOT NULL,
  error text,
  duration_ms integer
);

CREATE INDEX IF NOT EXISTS mcp_audit_log_user_idx ON public.mcp_audit_log (user_id, created_at DESC);

ALTER TABLE public.mcp_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mcp_audit_log_select ON public.mcp_audit_log;
CREATE POLICY mcp_audit_log_select ON public.mcp_audit_log FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_superadmin_jwt());

REVOKE ALL ON public.mcp_audit_log FROM anon, authenticated;
GRANT SELECT ON public.mcp_audit_log TO authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_mcp_token(token_name text, valid_days integer DEFAULT 90)
RETURNS TABLE (id uuid, token text, token_prefix text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  plain text;
  new_id uuid;
  new_expires timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão ausente.' USING ERRCODE = '28000';
  END IF;
  IF NOT public.is_superadmin_jwt() THEN
    RAISE EXCEPTION 'Na fase 1, só o superadministrador cria tokens MCP.' USING ERRCODE = '42501';
  END IF;
  IF valid_days IS NULL OR valid_days < 1 OR valid_days > 365 THEN
    RAISE EXCEPTION 'Validade deve ficar entre 1 e 365 dias.' USING ERRCODE = '22023';
  END IF;

  -- Dois UUID v4 = 244 bits aleatórios, sem depender de pgcrypto.
  plain := 'siages_mcp_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  new_expires := now() + make_interval(days => valid_days);

  INSERT INTO public.mcp_access_tokens (user_id, name, token_hash, token_prefix, expires_at)
  VALUES (
    auth.uid(),
    btrim(coalesce(token_name, '')),
    encode(sha256(convert_to(plain, 'UTF8')), 'hex'),
    left(plain, 19),
    new_expires
  )
  RETURNING mcp_access_tokens.id INTO new_id;

  RETURN QUERY SELECT new_id, plain, left(plain, 19), new_expires;
END;
$$;

REVOKE ALL ON FUNCTION public.create_mcp_token(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_mcp_token(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_mcp_token(target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.mcp_access_tokens
     SET revoked_at = coalesce(revoked_at, now())
   WHERE id = target_id
     AND (user_id = auth.uid() OR public.is_superadmin_jwt());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Token não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  DELETE FROM public.mcp_session_cache WHERE token_id = target_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_mcp_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_mcp_token(uuid) TO authenticated;
