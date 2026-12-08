-- Guarda, por usuário, até quando as notificações do sino foram marcadas como lidas.
-- Antes isso ficava só no navegador (web) ou na memória do app (celular), e o contador
-- voltava a mostrar 20 novas notificações em outro navegador, aparelho ou ao reabrir o app.
CREATE TABLE IF NOT EXISTS public.user_notification_reads (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuarios leem sua leitura de notificacoes" ON public.user_notification_reads;
CREATE POLICY "Usuarios leem sua leitura de notificacoes"
  ON public.user_notification_reads
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Usuarios registram sua leitura de notificacoes" ON public.user_notification_reads;
CREATE POLICY "Usuarios registram sua leitura de notificacoes"
  ON public.user_notification_reads
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Usuarios atualizam sua leitura de notificacoes" ON public.user_notification_reads;
CREATE POLICY "Usuarios atualizam sua leitura de notificacoes"
  ON public.user_notification_reads
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.user_notification_reads TO authenticated;
