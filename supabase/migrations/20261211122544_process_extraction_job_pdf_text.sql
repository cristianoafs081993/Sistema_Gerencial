-- Texto primeiro na fila da IA: o texto do PDF e tirado uma vez e guardado no job, para as novas
-- tentativas nao baixarem o PDF do Storage de novo. O worker apaga o texto quando o job termina.
alter table public.process_extraction_jobs
  add column if not exists pdf_text text,
  add column if not exists pdf_text_meta jsonb;

comment on column public.process_extraction_jobs.pdf_text is
  'Texto do PDF montado por pagina, usado nas novas tentativas no lugar do PDF. Apagado quando o job termina.';
comment on column public.process_extraction_jobs.pdf_text_meta is
  'Resumo da leitura do texto: paginas sem texto, tamanho, se pode ir no lugar do PDF e se o resultado pelo texto veio incompleto.';
