-- A importacao de descentralizacoes passou a gravar cada NC no campus favorecido (coluna
-- "NC Item - Favorecido"). A mesma NC/data/PI/PTRES/natureza/valor se repete entre campi
-- (ex.: 2026NC000002 de R$ 10.000 para 18 campi), entao a chave unica precisa incluir o campus.
-- A nova chave e mais permissiva que a anterior: nenhuma linha existente viola o indice.
DROP INDEX IF EXISTS public.ux_descentralizacoes_import_with_nc;

CREATE UNIQUE INDEX IF NOT EXISTS ux_descentralizacoes_import_with_nc
  ON public.descentralizacoes (
    campus_uasg,
    data_emissao,
    upper(btrim(coalesce(plano_interno, ''))),
    btrim(coalesce(origem_recurso, '')),
    btrim(coalesce(natureza_despesa, '')),
    valor,
    btrim(nota_credito)
  )
  WHERE nota_credito IS NOT NULL;
