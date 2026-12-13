-- auth.uid() dentro de (select ...) nas 3 politicas de user_notification_reads: o Postgres
-- calcula o id uma vez por consulta, nao a cada linha (aviso auth_rls_initplan do Supabase).
-- Mesma logica, mesmos nomes, comandos e papeis. Reversao: ALTER POLICY com auth.uid() direto.
ALTER POLICY "Usuarios leem sua leitura de notificacoes"
  ON public.user_notification_reads
  USING (user_id = (select auth.uid()));

ALTER POLICY "Usuarios registram sua leitura de notificacoes"
  ON public.user_notification_reads
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Usuarios atualizam sua leitura de notificacoes"
  ON public.user_notification_reads
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
