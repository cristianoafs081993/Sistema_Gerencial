-- Módulo de Projetos: acompanhamento de programas e projetos institucionais.
--
-- Primeiro uso: ProTAD (Projeto de Transformação Digital da Administração), com os eixos
-- SIAGES, AMARES e SGCE. Estrutura:
--   projetos_programas  -> programa (vigência, valor global, DOA)
--   projetos            -> eixo/projeto do programa (centro de custo)
--   projetos_metas      -> metas com período previsto e valor (inclui DOA proporcional)
--   projetos_entregas   -> entregas de cada meta (checklist com evidência)
--   projetos_orcamento_itens -> orçamento por item e natureza
--   projetos_lancamentos     -> execução financeira (gasto ligado a item e meta)
--   projetos_parcelas        -> desembolsos previstos e recebidos do programa
--   projetos_indicadores     -> indicadores com meta e valor atual
--
-- Acesso: superadmin ou usuário de grupo com a tela 'projetos' liberada (Controle de usuários).
-- Fonte dos dados iniciais: documento PROTAD assinado (SUAP, 27/11/2026), seções 9, 10, 12, 15 e 16.

-- ---------------------------------------------------------------
-- 1. Permissão
-- ---------------------------------------------------------------
insert into public.screen_groups (id, name, sort_order)
values ('projetos', 'Projetos', 34)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

insert into public.app_screens (id, screen_group_id, name, path, sort_order, is_admin_only, is_active)
values ('projetos', 'projetos', 'ProTAD', '/projetos', 10, false, true)
on conflict (id) do update set
  screen_group_id = excluded.screen_group_id,
  name = excluded.name,
  path = excluded.path,
  sort_order = excluded.sort_order,
  is_admin_only = excluded.is_admin_only,
  is_active = excluded.is_active;

create or replace function public.projetos_pode_acessar()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_superadmin_jwt()
    or exists (
      select 1
      from public.user_group_memberships m
      join public.user_group_screen_permissions p on p.group_id = m.group_id
      where m.user_id = auth.uid()
        and p.screen_id = 'projetos'
        and p.can_access
    );
$$;

revoke all on function public.projetos_pode_acessar() from public, anon;
grant execute on function public.projetos_pode_acessar() to authenticated;

create or replace function public.projetos_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

-- ---------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------
create table if not exists public.projetos_programas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9_-]{2,30}$'),
  nome text not null,
  descricao text,
  inicio date not null,
  fim date not null check (fim > inicio),
  doa_percentual numeric(5,2) not null default 0,
  fundacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.projetos (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.projetos_programas(id) on delete cascade,
  codigo text not null check (codigo ~ '^[A-Z0-9_-]{2,30}$'),
  nome text not null,
  descricao text,
  responsavel text,
  valor_doa numeric(14,2) not null default 0 check (valor_doa >= 0),
  unidades_previstas int check (unidades_previstas is null or unidades_previstas >= 0),
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (programa_id, codigo)
);

create table if not exists public.projetos_metas (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  codigo text not null,
  titulo text not null,
  produto text,
  resultado_esperado text,
  inicio_previsto date not null,
  fim_previsto date not null check (fim_previsto >= inicio_previsto),
  valor_previsto numeric(14,2) not null default 0 check (valor_previsto >= 0),
  suspensa boolean not null default false,
  observacao text check (observacao is null or char_length(observacao) <= 2000),
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (projeto_id, codigo)
);

create table if not exists public.projetos_entregas (
  id uuid primary key default gen_random_uuid(),
  meta_id uuid not null references public.projetos_metas(id) on delete cascade,
  letra text not null,
  descricao text not null,
  concluida boolean not null default false,
  concluida_em date,
  responsavel text check (responsavel is null or char_length(responsavel) <= 200),
  evidencia_url text check (evidencia_url is null or evidencia_url ~* '^https?://'),
  evidencia_descricao text check (evidencia_descricao is null or char_length(evidencia_descricao) <= 1000),
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (meta_id, letra)
);

create table if not exists public.projetos_orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  natureza text not null,
  item text not null,
  quantidade numeric(12,2),
  periodo text,
  valor_unitario numeric(14,2),
  valor_previsto numeric(14,2) not null check (valor_previsto >= 0),
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (projeto_id, item)
);

create table if not exists public.projetos_lancamentos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  orcamento_item_id uuid references public.projetos_orcamento_itens(id) on delete set null,
  meta_id uuid references public.projetos_metas(id) on delete set null,
  data date not null,
  descricao text not null check (char_length(btrim(descricao)) between 3 and 500),
  valor numeric(14,2) not null check (valor > 0),
  favorecido text check (favorecido is null or char_length(favorecido) <= 200),
  documento text check (documento is null or char_length(documento) <= 200),
  evidencia_url text check (evidencia_url is null or evidencia_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create index if not exists projetos_lancamentos_projeto_data_idx
  on public.projetos_lancamentos (projeto_id, data desc);

create table if not exists public.projetos_parcelas (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.projetos_programas(id) on delete cascade,
  numero int not null check (numero > 0),
  previsao date not null,
  previsao_rotulo text,
  valor_previsto numeric(14,2) not null check (valor_previsto >= 0),
  recebida_em date,
  valor_recebido numeric(14,2) check (valor_recebido is null or valor_recebido >= 0),
  documento text check (documento is null or char_length(documento) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (programa_id, numero)
);

create table if not exists public.projetos_indicadores (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.projetos_programas(id) on delete cascade,
  projeto_id uuid references public.projetos(id) on delete cascade,
  codigo text not null,
  nome text not null,
  unidade text not null,
  forma_afericao text,
  metas text[] not null default '{}',
  valor_meta numeric(14,2),
  valor_atual numeric(14,2),
  observacao text check (observacao is null or char_length(observacao) <= 1000),
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (programa_id, codigo)
);


-- Implantação por unidade (AMARES: 21 unidades previstas, com responsável local e eletricista)
create table if not exists public.projetos_unidades (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 2 and 120),
  campus_uasg text,
  responsavel_local text check (responsavel_local is null or char_length(responsavel_local) <= 200),
  status text not null default 'nao_iniciada'
    check (status in ('nao_iniciada', 'diagnostico', 'instalacao', 'testes', 'implantada')),
  ac_previstos int not null default 0 check (ac_previstos >= 0),
  ac_automatizados int not null default 0 check (ac_automatizados >= 0),
  iluminacao_prevista int not null default 0 check (iluminacao_prevista >= 0),
  iluminacao_automatizada int not null default 0 check (iluminacao_automatizada >= 0),
  eletricista_contratado boolean not null default false,
  observacao text check (observacao is null or char_length(observacao) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (projeto_id, nome)
);

comment on table public.projetos_unidades is
  'Implantação de um projeto por unidade (ex.: AMARES nos campi), com responsável local, status e quantitativos.';

comment on table public.projetos_programas is 'Programas acompanhados no módulo Projetos (ex.: ProTAD).';
comment on table public.projetos is 'Eixos/projetos de um programa; cada um é um centro de custo.';
comment on table public.projetos_metas is 'Metas de cada projeto com período e valor previstos (valor inclui DOA proporcional).';
comment on table public.projetos_entregas is 'Entregas previstas de cada meta; marcadas com data, responsável e evidência.';
comment on table public.projetos_orcamento_itens is 'Orçamento operacional por item e natureza de despesa, mais a DOA da fundação.';
comment on table public.projetos_lancamentos is 'Execução financeira: gastos registrados, ligados a item do orçamento e meta.';
comment on table public.projetos_parcelas is 'Parcelas de desembolso do programa (previsto e recebido).';
comment on table public.projetos_indicadores is 'Indicadores de desempenho; projeto_id nulo = indicador institucional do programa.';

-- ---------------------------------------------------------------
-- 3. updated_at / updated_by
-- ---------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'projetos_programas', 'projetos', 'projetos_metas', 'projetos_entregas',
    'projetos_orcamento_itens', 'projetos_lancamentos', 'projetos_parcelas', 'projetos_indicadores',
    'projetos_unidades'
  ] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.projetos_touch_updated_at()',
      t || '_touch', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------
-- 4. RLS: quem tem a tela 'projetos' lê e edita; superadmin também
-- ---------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'projetos_programas', 'projetos', 'projetos_metas', 'projetos_entregas',
    'projetos_orcamento_itens', 'projetos_lancamentos', 'projetos_parcelas', 'projetos_indicadores',
    'projetos_unidades'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_acesso', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.projetos_pode_acessar()) with check (public.projetos_pode_acessar())',
      t || '_acesso', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------
-- 5. Dados iniciais do ProTAD
-- ---------------------------------------------------------------
insert into public.projetos_programas (codigo, nome, descricao, inicio, fim, doa_percentual, fundacao)
values (
  'PROTAD',
  'ProTAD',
  'Projeto de Transformação Digital da Administração do IFRN: implantação do SIAGES, do AMARES e do Sistema de Gestão de Carregadores Elétricos (SGCE).',
  '2026-12-15',
  '2028-12-14',
  5,
  'FUNCERN'
)
on conflict (codigo) do nothing;

insert into public.projetos (programa_id, codigo, nome, descricao, valor_doa, unidades_previstas, ordem)
select p.id, v.codigo, v.nome, v.descricao, v.valor_doa, v.unidades, v.ordem
from public.projetos_programas p
cross join (values
  ('SIAGES', 'SIAGES', 'Sistema Integrado de Gestão Administrativa e Estratégica: plataforma de integração e apoio à gestão administrativa.', 1610.53, null::int, 1),
  ('AMARES', 'AMARES', 'Automação de aparelhos de ar-condicionado e iluminação nas salas de aula dos campi e na Reitoria.', 38215.79, 21, 2),
  ('SGCE', 'SGCE', 'Sistema de Gestão de Carregadores Elétricos: créditos por GRU, recargas e ressarcimento, com experiência piloto.', 1263.15, null, 3)
) as v(codigo, nome, descricao, valor_doa, unidades, ordem)
where p.codigo = 'PROTAD'
on conflict (programa_id, codigo) do nothing;

-- Metas (Quadros 2A, 3, 4 e 5)
insert into public.projetos_metas
  (projeto_id, codigo, titulo, produto, resultado_esperado, inicio_previsto, fim_previsto, valor_previsto, ordem)
select pr.id, v.codigo, v.titulo, v.produto, v.resultado, v.inicio::date, v.fim::date, v.valor, v.ordem
from public.projetos pr
join public.projetos_programas pg on pg.id = pr.programa_id and pg.codigo = 'PROTAD'
join (values
  ('SIAGES', 'M1', 'Consolidar a arquitetura, governança e integração de dados do SIAGES',
   'Arquitetura funcional e tecnológica definida, regras de acesso estabelecidas, fontes de dados identificadas e plano de integração estruturado.',
   'Base estruturada e rastreável para sustentação das funcionalidades gerenciais do SIAGES.',
   '2026-12-15', '2027-02-28', 5263.16, 1),
  ('SIAGES', 'M2', 'Consolidar os módulos gerenciais essenciais do SIAGES',
   'Plataforma web institucional com módulos administrativos essenciais em funcionamento.',
   'Ampliação da capacidade de acompanhamento e tomada de decisão a partir de informações administrativas consolidadas.',
   '2026-12-15', '2027-04-30', 10526.32, 2),
  ('SIAGES', 'M3', 'Implantar funcionalidades de produtividade e automação administrativa',
   'Conjunto de ferramentas de apoio às rotinas administrativas integrado ao SIAGES.',
   'Redução de tarefas repetitivas, menor reentrada de dados e maior padronização dos procedimentos.',
   '2027-01-01', '2027-05-31', 5263.16, 3),
  ('SIAGES', 'M4', 'Implantar mecanismos de acesso contextual e apoio assistivo',
   'Funcionalidades de acesso contextual e apoio analítico disponibilizadas aos usuários.',
   'Melhor acesso às informações no contexto de trabalho e menos tempo na análise inicial de dados e documentos.',
   '2027-02-01', '2027-06-30', 5894.74, 4),
  ('SIAGES', 'M5', 'Capacitar usuários e validar o SIAGES',
   'Usuários capacitados, sistema testado e documentação disponibilizada.',
   'Adoção institucional das funcionalidades e condições para continuidade do sistema.',
   '2027-04-01', '2027-06-30', 5263.15, 5),
  ('AMARES', 'M6', 'Desenvolver a plataforma central de gerenciamento do AMARES',
   'Sistema web destinado ao gerenciamento remoto dos equipamentos automatizados.',
   'Plataforma institucional capaz de centralizar o gerenciamento dos dispositivos automatizados.',
   '2026-12-15', '2027-06-30', 78947.37, 6),
  ('AMARES', 'M7', 'Customizar e validar os dispositivos de automação',
   'Dispositivos de comunicação e controle adaptados às necessidades do IFRN.',
   'Solução de hardware compatível com os equipamentos e com a plataforma desenvolvida.',
   '2027-01-01', '2027-08-31', 350763.15, 7),
  ('AMARES', 'M8', 'Automatizar aparelhos de ar-condicionado',
   'Aparelhos de ar-condicionado integrados ao AMARES e aptos ao gerenciamento remoto.',
   'Maior controle sobre a climatização e menor dependência de operação manual.',
   '2027-04-01', '2028-08-31', 133500.00, 8),
  ('AMARES', 'M9', 'Automatizar sistemas de iluminação',
   '890 pontos de iluminação dos ambientes selecionados integrados ao AMARES.',
   'Melhor controle da iluminação e programação automática de funcionamento.',
   '2027-06-01', '2028-08-31', 89000.00, 9),
  ('AMARES', 'M10', 'Implantar o AMARES nas unidades participantes',
   'Solução implantada e operacional nas unidades previstas no projeto.',
   'Automação em escala institucional, abrangendo os ambientes e equipamentos definidos no projeto.',
   '2027-05-01', '2028-10-31', 88421.05, 10),
  ('AMARES', 'M11', 'Capacitar responsáveis locais e consolidar a documentação do AMARES',
   'Responsáveis locais capacitados e documentação técnica e operacional disponibilizada.',
   'Capacidade institucional de operação, manutenção e futura expansão da solução.',
   '2028-05-01', '2028-12-14', 23684.22, 11),
  ('SGCE', 'M12', 'Desenvolver o Sistema de Gestão de Carregadores Elétricos',
   'Plataforma web do SGCE desenvolvida e disponível para testes.',
   'Sistema capaz de gerenciar usuários, créditos, consumo e utilização dos carregadores.',
   '2026-12-15', '2027-03-31', 2105.26, 12),
  ('SGCE', 'M13', 'Desenvolver o fluxo de pagamentos e créditos via GRU',
   'Mecanismo de registro e conciliação dos pagamentos realizados pelos usuários.',
   'Mecanismo seguro e rastreável para ressarcimento dos custos das recargas.',
   '2027-01-01', '2027-04-30', 1052.63, 13),
  ('SGCE', 'M14', 'Implantar infraestrutura piloto de carregamento elétrico',
   'Ponto de recarga instalado e integrado ao sistema em ambiente piloto.',
   'Infraestrutura física para validação prática do sistema.',
   '2027-02-01', '2027-05-31', 21052.63, 14),
  ('SGCE', 'M15', 'Realizar experiência piloto do SGCE',
   'Experiência piloto concluída e documentada.',
   'Validação dos fluxos tecnológicos, financeiros e administrativos do uso dos carregadores.',
   '2027-04-01', '2027-08-31', 736.84, 15),
  ('SGCE', 'M16', 'Consolidar documentação e proposta de expansão do SGCE',
   'Relatório técnico e operacional do piloto.',
   'Conhecimento institucional para subsidiar a expansão do SGCE a outros campi.',
   '2027-07-01', '2027-10-31', 315.79, 16)
) as v(projeto, codigo, titulo, produto, resultado, inicio, fim, valor, ordem) on v.projeto = pr.codigo
on conflict (projeto_id, codigo) do nothing;

-- Entregas previstas (seção 9)
insert into public.projetos_entregas (meta_id, letra, descricao, ordem)
select m.id, v.letra, v.descricao, v.ordem
from public.projetos_metas m
join public.projetos pr on pr.id = m.projeto_id
join public.projetos_programas pg on pg.id = pr.programa_id and pg.codigo = 'PROTAD'
join (values
  ('M1', 'a', 'Levantamento e priorização das fontes de dados', 1),
  ('M1', 'b', 'Definição dos fluxos de integração', 2),
  ('M1', 'c', 'Definição de perfis de acesso', 3),
  ('M1', 'd', 'Estabelecimento de regras de rastreabilidade', 4),
  ('M1', 'e', 'Documentação da arquitetura do sistema', 5),
  ('M1', 'f', 'Definição dos mecanismos de atualização e sincronização das informações', 6),
  ('M2', 'a', 'Painel executivo', 1),
  ('M2', 'b', 'Acompanhamento do planejamento', 2),
  ('M2', 'c', 'Acompanhamento da execução orçamentária e financeira', 3),
  ('M2', 'd', 'Consulta de créditos e descentralizações', 4),
  ('M2', 'e', 'Acompanhamento de empenhos, liquidações, pagamentos e saldos', 5),
  ('M2', 'f', 'Painel de contratos', 6),
  ('M2', 'g', 'Painel de compras, pregões e atas', 7),
  ('M2', 'h', 'Relatórios e filtros gerenciais', 8),
  ('M3', 'a', 'Modelos institucionais de documentos', 1),
  ('M3', 'b', 'Geração de documentos com dados estruturados', 2),
  ('M3', 'c', 'Atalhos de texto', 3),
  ('M3', 'd', 'Paleta de comandos', 4),
  ('M3', 'e', 'Notificações e alertas', 5),
  ('M3', 'f', 'Listas de verificação', 6),
  ('M3', 'g', 'Ferramentas de consulta contextual', 7),
  ('M4', 'a', 'Extensão de navegador ou ferramenta equivalente', 1),
  ('M4', 'b', 'Consulta contextual de dados vinculados a processos', 2),
  ('M4', 'c', 'Funcionalidades de síntese e apoio analítico', 3),
  ('M4', 'd', 'Recursos de inteligência artificial assistiva, quando tecnicamente viáveis', 4),
  ('M4', 'e', 'Mecanismos de revisão humana e rastreabilidade das respostas', 5),
  ('M5', 'a', 'Capacitação dos usuários', 1),
  ('M5', 'b', 'Materiais de apoio', 2),
  ('M5', 'c', 'Documentação funcional', 3),
  ('M5', 'd', 'Testes de usabilidade', 4),
  ('M5', 'e', 'Registros das validações', 5),
  ('M5', 'f', 'Ajustes decorrentes da utilização inicial', 6),
  ('M6', 'a', 'Cadastro das unidades e ambientes', 1),
  ('M6', 'b', 'Cadastro de equipamentos', 2),
  ('M6', 'c', 'Cadastro de usuários e perfis de acesso', 3),
  ('M6', 'd', 'Painel de controle', 4),
  ('M6', 'e', 'Programação de horários', 5),
  ('M6', 'f', 'Configuração de horários pelos usuários autorizados', 6),
  ('M6', 'g', 'Registro de comandos e ocorrências', 7),
  ('M6', 'h', 'Funcionalidades de acionamento individual e coletivo', 8),
  ('M7', 'a', 'Seleção dos componentes', 1),
  ('M7', 'b', 'Configuração dos módulos', 2),
  ('M7', 'c', 'Programação dos dispositivos', 3),
  ('M7', 'd', 'Adaptação às características dos equipamentos', 4),
  ('M7', 'e', 'Testes de comunicação', 5),
  ('M7', 'f', 'Testes de estabilidade', 6),
  ('M7', 'g', 'Documentação técnica', 7),
  ('M8', 'a', 'Instalação dos dispositivos', 1),
  ('M8', 'b', 'Adequação dos pontos elétricos necessários', 2),
  ('M8', 'c', 'Integração com o sistema', 3),
  ('M8', 'd', 'Testes de acionamento e desligamento', 4),
  ('M8', 'e', 'Testes de programação', 5),
  ('M8', 'f', 'Configuração de parâmetros de temperatura', 6),
  ('M8', 'g', 'Validação do funcionamento em ambiente real', 7),
  ('M9', 'a', 'Instalação dos dispositivos de controle', 1),
  ('M9', 'b', 'Adequações elétricas necessárias', 2),
  ('M9', 'c', 'Integração ao sistema', 3),
  ('M9', 'd', 'Acionamento e desligamento remoto', 4),
  ('M9', 'e', 'Programação de horários', 5),
  ('M9', 'f', 'Testes de funcionamento', 6),
  ('M9', 'g', 'Validação dos ambientes automatizados', 7),
  ('M10', 'a', 'Diagnóstico dos ambientes', 1),
  ('M10', 'b', 'Definição dos equipamentos contemplados', 2),
  ('M10', 'c', 'Instalação dos dispositivos', 3),
  ('M10', 'd', 'Adequações elétricas', 4),
  ('M10', 'e', 'Configuração dos usuários responsáveis', 5),
  ('M10', 'f', 'Testes de operação', 6),
  ('M10', 'g', 'Acompanhamento da implantação', 7),
  ('M11', 'a', 'Capacitação dos responsáveis', 1),
  ('M11', 'b', 'Manual de utilização', 2),
  ('M11', 'c', 'Manual técnico', 3),
  ('M11', 'd', 'Procedimentos de manutenção', 4),
  ('M11', 'e', 'Registro das configurações', 5),
  ('M11', 'f', 'Documentação dos componentes utilizados', 6),
  ('M12', 'a', 'Cadastro de usuários', 1),
  ('M12', 'b', 'Cadastro dos carregadores', 2),
  ('M12', 'c', 'Gestão de créditos', 3),
  ('M12', 'd', 'Controle de saldos', 4),
  ('M12', 'e', 'Registro das sessões de recarga', 5),
  ('M12', 'f', 'Histórico de utilização', 6),
  ('M12', 'g', 'Painel administrativo', 7),
  ('M12', 'h', 'Relatórios gerenciais', 8),
  ('M13', 'a', 'Definição do fluxo administrativo', 1),
  ('M13', 'b', 'Registro das GRUs', 2),
  ('M13', 'c', 'Associação do pagamento ao usuário', 3),
  ('M13', 'd', 'Disponibilização dos créditos', 4),
  ('M13', 'e', 'Atualização dos saldos', 5),
  ('M13', 'f', 'Rastreabilidade entre pagamento e consumo', 6),
  ('M14', 'a', 'Aquisição do carregador tipo wallbox', 1),
  ('M14', 'b', 'Aquisição dos materiais elétricos necessários', 2),
  ('M14', 'c', 'Instalação do equipamento', 3),
  ('M14', 'd', 'Configuração da infraestrutura', 4),
  ('M14', 'e', 'Integração com o SGCE', 5),
  ('M14', 'f', 'Testes de funcionamento', 6),
  ('M15', 'a', 'Cadastro dos usuários participantes', 1),
  ('M15', 'b', 'Realização de recargas', 2),
  ('M15', 'c', 'Registro do consumo', 3),
  ('M15', 'd', 'Registro dos créditos', 4),
  ('M15', 'e', 'Dedução dos valores utilizados', 5),
  ('M15', 'f', 'Acompanhamento dos saldos', 6),
  ('M15', 'g', 'Coleta de ocorrências e sugestões', 7),
  ('M15', 'h', 'Avaliação da experiência', 8),
  ('M16', 'a', 'Documentação da solução', 1),
  ('M16', 'b', 'Análise dos resultados do piloto', 2),
  ('M16', 'c', 'Registro das dificuldades identificadas', 3),
  ('M16', 'd', 'Proposição de ajustes', 4),
  ('M16', 'e', 'Definição de requisitos para expansão', 5),
  ('M16', 'f', 'Relatório final', 6)
) as v(meta, letra, descricao, ordem) on v.meta = m.codigo
on conflict (meta_id, letra) do nothing;

-- Orçamento operacional (Tabelas 8, 9 e 10) e DOA proporcional (Tabela 13)
insert into public.projetos_orcamento_itens
  (projeto_id, natureza, item, quantidade, periodo, valor_unitario, valor_previsto, ordem)
select pr.id, v.natureza, v.item, v.qtd, v.periodo, v.unitario, v.total, v.ordem
from public.projetos pr
join public.projetos_programas pg on pg.id = pr.programa_id and pg.codigo = 'PROTAD'
join (values
  ('AMARES', 'Bolsas', 'Coordenador-geral do PROTAD', 1::numeric, '24 meses', 4000.00::numeric, 96000.00::numeric, 1),
  ('AMARES', 'Bolsas', 'Subcoordenadores AMARES', 4, '24 meses', 2000.00, 192000.00, 2),
  ('AMARES', 'Bolsas', 'Bolsistas de técnico/graduação', 5, '24 meses', 800.00, 96000.00, 3),
  ('AMARES', 'Bolsas', 'Responsáveis locais pela implantação', 21, '1 mês', 1000.00, 21000.00, 4),
  ('AMARES', 'Material de consumo', 'Kits de climatização, iluminação e materiais de consumo', 890, null, 250.00, 222500.00, 5),
  ('AMARES', 'Serviços de terceiros PJ', 'Adequações elétricas nas unidades', 21, null, 3000.00, 63000.00, 6),
  ('AMARES', 'Serviços de terceiros PJ', 'Duas máquinas virtuais', null, '24 meses', 400.00, 9600.00, 7),
  ('AMARES', 'Máquinas e equipamentos', 'Notebook para desenvolvimento e implantação', 1, null, 7000.00, 7000.00, 8),
  ('AMARES', 'Diárias', 'Diárias adicionais do AMARES', null, null, null, 10000.00, 9),
  ('AMARES', 'Passagens e locomoção', 'Deslocamentos adicionais do AMARES', null, null, null, 9000.00, 10),
  ('AMARES', 'DOA FUNCERN', 'DOA proporcional (5%)', null, null, null, 38215.79, 99),
  ('SIAGES', 'Bolsas', 'Subcoordenador SIAGES', 1, '6 meses', 2000.00, 12000.00, 1),
  ('SIAGES', 'Diárias', 'Parcela de diárias atribuída ao SIAGES', null, null, null, 5000.00, 2),
  ('SIAGES', 'Passagens e locomoção', 'Parcela de deslocamentos atribuída ao SIAGES', null, null, null, 5000.00, 3),
  ('SIAGES', 'Serviços de terceiros PJ', 'Infraestrutura, nuvem e consumo de IA', null, null, null, 3600.00, 4),
  ('SIAGES', 'Serviços de terceiros PJ', 'Atividades de capacitação', null, null, null, 5000.00, 5),
  ('SIAGES', 'DOA FUNCERN', 'DOA proporcional (5%)', null, null, null, 1610.53, 99),
  ('SGCE', 'Bolsas', 'Subcoordenador SGCE', 1, '2 meses', 2000.00, 4000.00, 1),
  ('SGCE', 'Máquinas e equipamentos', 'Wallbox, componentes e materiais elétricos do piloto', null, null, null, 20000.00, 2),
  ('SGCE', 'DOA FUNCERN', 'DOA proporcional (5%)', null, null, null, 1263.15, 99)
) as v(projeto, natureza, item, qtd, periodo, unitario, total, ordem) on v.projeto = pr.codigo
on conflict (projeto_id, item) do nothing;

-- Desembolso (Tabela 15)
insert into public.projetos_parcelas (programa_id, numero, previsao, previsao_rotulo, valor_previsto)
select p.id, v.numero, v.previsao::date, v.rotulo, v.valor
from public.projetos_programas p
cross join (values
  (1, '2026-12-15', '15/12/2026', 236100.00),
  (2, '2027-02-01', 'fevereiro/2027', 585689.47)
) as v(numero, previsao, rotulo, valor)
where p.codigo = 'PROTAD'
on conflict (programa_id, numero) do nothing;

-- Indicadores (Quadros 8 a 12)
insert into public.projetos_indicadores
  (programa_id, projeto_id, codigo, nome, unidade, forma_afericao, metas, valor_meta, ordem)
select pg.id, pr.id, v.codigo, v.nome, v.unidade, v.forma, v.metas, v.meta, v.ordem
from public.projetos_programas pg
join (values
  ('SIAGES', 'I1', 'Arquitetura e plano de integração consolidados', 'Produto entregue', 'Documento técnico aprovado', array['M1'], 1::numeric, 1),
  ('SIAGES', 'I2', 'Módulos gerenciais implantados', 'Quantidade de módulos', 'Relatório de implantação', array['M2'], null, 2),
  ('SIAGES', 'I3', 'Funcionalidades de automação disponibilizadas', 'Quantidade de funcionalidades', 'Registro no sistema e relatório técnico', array['M3'], null, 3),
  ('SIAGES', 'I4', 'Recursos de acesso contextual implantados', 'Quantidade de recursos', 'Registro de entrega e validação', array['M4'], null, 4),
  ('SIAGES', 'I5', 'Usuários capacitados', 'Número de participantes', 'Lista de presença ou registro eletrônico', array['M5'], null, 5),
  ('SIAGES', 'I6', 'Funcionalidades validadas pelos usuários', '% das funcionalidades previstas', 'Relatório de aceite', array['M5'], 100, 6),
  ('SIAGES', 'I7', 'Documentação funcional e técnica produzida', 'Produto entregue', 'Manuais e documentação disponibilizados', array['M5'], 1, 7),
  ('AMARES', 'I8', 'Plataforma central de gerenciamento desenvolvida', 'Produto entregue', 'Sistema disponibilizado e validado', array['M6'], 1, 8),
  ('AMARES', 'I9', 'Dispositivos de automação customizados e testados', 'Quantidade de dispositivos', 'Registro de testes e instalação', array['M7'], null, 9),
  ('AMARES', 'I10', 'Aparelhos de ar-condicionado automatizados', 'Quantidade de equipamentos', 'Relatório de instalação', array['M8'], 890, 10),
  ('AMARES', 'I11', 'Pontos de iluminação automatizados', 'Quantidade de pontos', 'Relatório de implantação', array['M9'], 890, 11),
  ('AMARES', 'I12', 'Unidades com AMARES implantado', 'Quantidade de unidades', 'Termo ou relatório de implantação', array['M10'], 21, 12),
  ('AMARES', 'I13', 'Equipamentos com comunicação ativa', '% dos equipamentos instalados', 'Logs e painel do sistema', array['M8', 'M9'], 100, 13),
  ('AMARES', 'I14', 'Responsáveis locais capacitados', 'Número de servidores', 'Registro de capacitação', array['M11'], 21, 14),
  ('AMARES', 'I15', 'Documentação técnica e operacional concluída', 'Produto entregue', 'Manuais e documentação final', array['M11'], 1, 15),
  ('SGCE', 'I16', 'Plataforma SGCE desenvolvida', 'Produto entregue', 'Sistema disponível para operação', array['M12'], 1, 16),
  ('SGCE', 'I17', 'Fluxo de registro de pagamentos e créditos implantado', 'Produto entregue', 'Testes e relatório técnico', array['M13'], 1, 17),
  ('SGCE', 'I18', 'Ponto piloto de recarga implantado', 'Quantidade de pontos', 'Registro de instalação', array['M14'], 1, 18),
  ('SGCE', 'I19', 'Usuários participantes do piloto cadastrados', 'Número de usuários', 'Base de dados do sistema', array['M15'], null, 19),
  ('SGCE', 'I20', 'Sessões de recarga registradas', 'Quantidade de sessões', 'Logs do SGCE', array['M15'], null, 20),
  ('SGCE', 'I21', 'Consumo de energia registrado pelo sistema', 'kWh', 'Relatório do sistema', array['M15'], null, 21),
  ('SGCE', 'I22', 'Créditos conciliados com consumo', '% conciliado', 'Relatório financeiro do SGCE', array['M13'], 100, 22),
  ('SGCE', 'I23', 'Experiência piloto concluída', 'Produto entregue', 'Relatório de validação', array['M15'], 1, 23),
  ('SGCE', 'I24', 'Relatório de expansão elaborado', 'Produto entregue', 'Documento técnico final', array['M16'], 1, 24),
  (null, 'I25', 'Eixos tecnológicos implantados', 'Quantidade', 'Relatório consolidado', array[]::text[], 3, 25),
  (null, 'I26', 'Produtos tecnológicos entregues', 'Quantidade', 'Termos de aceite e relatórios', array[]::text[], null, 26),
  (null, 'I27', 'Unidades institucionais alcançadas', 'Quantidade de unidades', 'Relatório de execução', array[]::text[], null, 27),
  (null, 'I28', 'Servidores e estudantes capacitados ou envolvidos', 'Número de participantes', 'Registros do projeto', array[]::text[], null, 28),
  (null, 'I29', 'Metas concluídas', '% das metas previstas', 'Relatório de acompanhamento', array[]::text[], 100, 29),
  (null, 'I30', 'Documentação técnica consolidada', '% do conjunto de produtos', 'Verificação documental', array[]::text[], 100, 30)
) as v(projeto, codigo, nome, unidade, forma, metas, meta, ordem) on true
left join public.projetos pr on pr.programa_id = pg.id and pr.codigo = v.projeto
where pg.codigo = 'PROTAD'
on conflict (programa_id, codigo) do nothing;
