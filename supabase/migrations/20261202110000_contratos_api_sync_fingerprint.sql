-- Impressão digital do último sync de cada contrato do Contratos.gov.
-- O sync-contratos-comprasnet compara esse valor para não apagar e reinserir
-- contrato e filhos (faturas, itens, empenhos, histórico, recursos) quando
-- nada mudou na API, reduzindo o consumo de Disk IO do banco.
alter table public.contratos_api
  add column if not exists sync_fingerprint text;

comment on column public.contratos_api.sync_fingerprint is
  'SHA-256 do payload gravado pelo sync-contratos-comprasnet; igual ao da execução atual = contrato e filhos não são regravados.';
