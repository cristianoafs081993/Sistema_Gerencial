import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

import {
  McpToolError,
  readOptionalBoolean,
  readOptionalDate,
  readOptionalInteger,
  readOptionalString,
  readRequiredString,
  readUasg,
  toIlikePattern,
  type McpToolDefinition,
} from '../_shared/mcp_protocol.ts';
import {
  LICITACAO_LIST_COLUMNS,
  MOVIMENTACOES_MAX_DIAS,
  RESUMO_GROUP_FIELDS,
  diasAteVencer,
  diasEntre,
  extractLicitacaoItens,
  isAtaVigente,
  isInPeriodo,
  mapLicitacaoResumo,
  motivosNoPeriodo,
  operacoesNoPeriodo,
  periodoInicioUtc,
  resolvePeriodo,
  roundMoney,
  summarizeOrcamento,
  toNumber,
  toSaoPauloDate,
  type ResumoGroupField,
} from '../_shared/mcp_siages.ts';

export type McpContext = {
  /** Cliente com o JWT do usuário: toda leitura de dados de negócio passa pela RLS. */
  userDb: SupabaseClient;
  /** Service role: usado só para metadados do próprio usuário (grupos, autorização SUAP). */
  adminDb: SupabaseClient;
  userId: string;
  email: string | null;
  appMetadata: Record<string, unknown>;
};

const IFRN_CNPJ = '10877412000168';
const PAGE_SIZE = 1000;
const MAX_ROWS_RESUMO = 20000;
const MAX_ITENS_DETALHE = 200;

function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

function dbError(context: string, error: { message?: string } | null) {
  console.error(`Erro de banco em ${context}:`, error);
  return new McpToolError(`Não foi possível consultar ${context}.`);
}

async function currentCampusUasg(ctx: McpContext): Promise<string> {
  const { data, error } = await ctx.userDb.from('user_campus_preferences').select('campus_uasg').eq('user_id', ctx.userId).maybeSingle();
  if (error) throw dbError('o campus ativo', error);
  return (data?.campus_uasg as string | undefined) || '158366';
}

async function fetchAllPages<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>, context: string) {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS_RESUMO; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw dbError(context, error);
    const page = data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

function paging(args: Record<string, unknown>, defaultLimit = 20, maxLimit = 50) {
  const limite = readOptionalInteger(args, 'limite', { min: 1, max: maxLimit }) ?? defaultLimit;
  const pagina = readOptionalInteger(args, 'pagina', { min: 1, max: 1000 }) ?? 1;
  const from = (pagina - 1) * limite;
  return { limite, pagina, from, to: from + limite - 1 };
}

const paginationSchema = {
  limite: { type: 'integer', minimum: 1, maximum: 50, description: 'Itens por página (padrão 20).' },
  pagina: { type: 'integer', minimum: 1, description: 'Página, começando em 1.' },
};

// ---------------------------------------------------------------------------
// whoami / campi
// ---------------------------------------------------------------------------

const whoami: McpToolDefinition<McpContext> = {
  name: 'whoami',
  title: 'Quem sou eu no SIAGES',
  description: 'Mostra o usuário dono do token, matrícula SUAP, grupos, campus ativo (UASG) e campi permitidos. Use antes das outras tools para saber o escopo dos dados.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  handler: async (_args, ctx) => {
    const campusAtivo = await currentCampusUasg(ctx);
    const matricula = typeof ctx.appMetadata.matricula === 'string' ? ctx.appMetadata.matricula : null;

    const [groupsResult, campusResult, grantCampiResult] = await Promise.all([
      ctx.adminDb.from('user_group_memberships').select('user_groups(slug,name)').eq('user_id', ctx.userId),
      ctx.adminDb.from('licitacoes_pncp_uasgs').select('codigo_uasg,nome_uasg').eq('codigo_uasg', campusAtivo).maybeSingle(),
      matricula
        ? ctx.adminDb.from('user_access_grant_campi').select('campus_uasg').eq('matricula', matricula)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (groupsResult.error) throw dbError('os grupos do usuário', groupsResult.error);

    const grupos = (groupsResult.data || [])
      .map((row: Record<string, unknown>) => row.user_groups as { slug?: string; name?: string } | null)
      .filter(Boolean)
      .map((group) => ({ slug: group!.slug, nome: group!.name }));
    const campiPermitidos = (grantCampiResult.data || []).map((row: Record<string, unknown>) => row.campus_uasg as string);

    return {
      email: ctx.email,
      matricula,
      vinculo_suap: ctx.appMetadata.suap_vinculo ?? null,
      campus_suap: ctx.appMetadata.suap_campus ?? null,
      campus_ativo: { uasg: campusAtivo, nome: (campusResult.data?.nome_uasg as string | undefined) ?? null },
      campi_permitidos: campiPermitidos.length ? campiPermitidos : 'sem restrição cadastrada',
      grupos,
      observacao: 'Orçamento e empenhos mostram só o campus ativo (como no site). Para trocar, mude o campus no SIAGES.',
    };
  },
};

const listarCampi: McpToolDefinition<McpContext> = {
  name: 'listar_campi',
  title: 'Listar campi e UASGs do IFRN',
  description: 'Lista as UASGs do IFRN (código de 6 dígitos e nome). Use para descobrir o código de um campus pelo nome.',
  inputSchema: {
    type: 'object',
    properties: { busca: { type: 'string', description: 'Parte do nome do campus, opcional.' } },
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const busca = readOptionalString(args, 'busca', 80);
    let query = ctx.userDb.from('licitacoes_pncp_uasgs').select('codigo_uasg,nome_uasg').eq('cnpj_orgao', IFRN_CNPJ).order('nome_uasg');
    if (busca) query = query.ilike('nome_uasg', toIlikePattern(busca));
    const { data, error } = await query.limit(100);
    if (error) throw dbError('as UASGs', error);
    return { campi: (data || []).map((row) => ({ uasg: row.codigo_uasg, nome: row.nome_uasg })) };
  },
};

// ---------------------------------------------------------------------------
// Licitações (PNCP)
// ---------------------------------------------------------------------------

const listarLicitacoes: McpToolDefinition<McpContext> = {
  name: 'listar_licitacoes',
  title: 'Listar licitações',
  description: [
    'Lista licitações (pregões) espelhadas do PNCP pelo SIAGES, mais recentes primeiro.',
    'Por padrão filtra pela UASG do campus ativo; use `todas_uasgs: true` para o IFRN inteiro ou informe `uasg`.',
    '`objeto` busca no objeto da compra; `item` busca na descrição dos itens; `busca` procura em número, processo e nome da UASG.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      uasg: { type: 'string', pattern: '^\\d{6}$', description: 'Código UASG. Padrão: campus ativo.' },
      todas_uasgs: { type: 'boolean', description: 'Ignora o filtro de UASG.' },
      ano: { type: 'integer', minimum: 2000, maximum: 2100, description: 'Ano da compra.' },
      situacao: { type: 'string', description: 'Parte do nome da situação, ex.: "Divulgada", "Homologada", "Encerrada".' },
      objeto: { type: 'string', description: 'Texto no objeto da compra.' },
      item: { type: 'string', description: 'Texto na descrição dos itens da licitação.' },
      busca: { type: 'string', description: 'Número de controle, número da compra, processo ou UASG.' },
      srp: { type: 'boolean', description: 'Só registro de preços (true) ou só sem SRP (false).' },
      publicada_desde: { type: 'string', format: 'date', description: 'Data mínima de publicação no PNCP (AAAA-MM-DD).' },
      publicada_ate: { type: 'string', format: 'date', description: 'Data máxima de publicação no PNCP (AAAA-MM-DD).' },
      ...paginationSchema,
    },
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const todas = readOptionalBoolean(args, 'todas_uasgs') ?? false;
    const uasg = todas ? null : (readUasg(args) ?? await currentCampusUasg(ctx));
    const ano = readOptionalInteger(args, 'ano', { min: 2000, max: 2100 });
    const situacao = readOptionalString(args, 'situacao', 80);
    const objeto = readOptionalString(args, 'objeto', 120);
    const item = readOptionalString(args, 'item', 120);
    const busca = readOptionalString(args, 'busca', 80);
    const srp = readOptionalBoolean(args, 'srp');
    const desde = readOptionalDate(args, 'publicada_desde');
    const ate = readOptionalDate(args, 'publicada_ate');
    const { limite, pagina, from, to } = paging(args);

    let query = ctx.userDb.from('licitacoes_pncp').select(LICITACAO_LIST_COLUMNS, { count: 'exact' });
    if (uasg) query = query.eq('uasg_codigo', uasg);
    if (ano) query = query.eq('ano_compra', ano);
    if (situacao) query = query.ilike('situacao_compra_nome', toIlikePattern(situacao));
    if (objeto) query = query.ilike('objeto_compra', toIlikePattern(objeto));
    if (item) {
      // Itens gravados pela sincronização rotativa (licitacoes_pncp_itens).
      const { data: itemRows, error: itemError } = await ctx.userDb
        .from('licitacoes_pncp_itens')
        .select('numero_controle_pncp')
        .ilike('descricao', toIlikePattern(item))
        .limit(500);
      if (itemError) throw dbError('os itens das licitações', itemError);
      const numeros = Array.from(new Set((itemRows || []).map((row) => row.numero_controle_pncp as string)));
      if (!numeros.length) return { filtro_uasg: uasg ?? 'todas', total: 0, pagina, limite, licitacoes: [] };
      query = query.in('numero_controle_pncp', numeros);
    }
    if (srp !== null) query = query.eq('srp', srp);
    if (desde) query = query.gte('data_publicacao_pncp', `${desde}T00:00:00Z`);
    if (ate) query = query.lte('data_publicacao_pncp', `${ate}T23:59:59Z`);
    if (busca) {
      const pattern = toIlikePattern(busca);
      query = query.or(['numero_controle_pncp', 'numero_compra', 'processo', 'uasg_nome'].map((col) => `${col}.ilike.${pattern}`).join(','));
    }

    const { data, error, count } = await query
      .order('data_publicacao_pncp', { ascending: false, nullsFirst: false })
      .range(from, to);
    if (error) throw dbError('as licitações', error);

    return {
      filtro_uasg: uasg ?? 'todas',
      total: count ?? null,
      pagina,
      limite,
      licitacoes: (data || []).map((row) => mapLicitacaoResumo(row as unknown as Record<string, unknown>)),
    };
  },
};

const detalharLicitacao: McpToolDefinition<McpContext> = {
  name: 'detalhar_licitacao',
  title: 'Detalhar licitação',
  description: [
    'Detalha uma licitação pelo número de controle PNCP: dados completos, itens com resultado (fornecedor vencedor e valor homologado),',
    'o que saiu dela (atas e contratos) e a execução (notas de empenho vinculadas, com empenhado, liquidado e pago do SIAFI).',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      numero_controle_pncp: { type: 'string', description: 'Ex.: 10877412000168-1-000123/2026' },
      item: { type: 'string', description: 'Filtra os itens pela descrição.' },
    },
    required: ['numero_controle_pncp'],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const numero = readRequiredString(args, 'numero_controle_pncp', 60);
    const itemBusca = readOptionalString(args, 'item', 120);
    const { data, error } = await ctx.userDb.from('licitacoes_pncp').select('*').eq('numero_controle_pncp', numero).maybeSingle();
    if (error) throw dbError('a licitação', error);
    if (!data) throw new McpToolError(`Licitação ${numero} não encontrada no SIAGES.`);

    const { raw_data: rawData, compras_gov_data: _comprasGov, sync_run_id: _syncRun, ...licitacao } = data as Record<string, unknown>;

    let itensQuery = ctx.userDb
      .from('licitacoes_pncp_itens')
      .select('numero_item,descricao,material_ou_servico,unidade_medida,quantidade,valor_unitario_estimado,valor_total_estimado,situacao_item,criterio_julgamento,tem_resultado', { count: 'exact' })
      .eq('numero_controle_pncp', numero)
      .order('numero_item')
      .limit(MAX_ITENS_DETALHE);
    if (itemBusca) itensQuery = itensQuery.ilike('descricao', toIlikePattern(itemBusca));

    const [itensResult, resultadosResult, desdobramentos, execucao] = await Promise.all([
      itensQuery,
      ctx.userDb
        .from('licitacoes_pncp_resultados')
        .select('numero_item,fornecedor_ni,fornecedor_nome,porte_fornecedor,quantidade_homologada,valor_unitario_homologado,valor_total_homologado,percentual_desconto,data_resultado,situacao')
        .eq('numero_controle_pncp', numero)
        .order('numero_item')
        .limit(1000),
      ctx.userDb.rpc('licitacao_pncp_desdobramentos', { p_numero_controle: numero }),
      ctx.userDb.rpc('licitacao_pncp_execucao', { p_numero_controle: numero }),
    ]);
    if (itensResult.error) throw dbError('os itens da licitação', itensResult.error);
    if (resultadosResult.error) console.error('Falha ao ler resultados da licitação:', resultadosResult.error);
    if (desdobramentos.error) console.error('Falha ao ler atas/contratos da licitação:', desdobramentos.error);
    if (execucao.error) console.error('Falha ao ler a execução da licitação:', execucao.error);

    const resultadosPorItem = groupBy((resultadosResult.data || []) as Record<string, unknown>[], (row) => Number(row.numero_item));
    const itensRows = (itensResult.data || []) as Record<string, unknown>[];
    // Licitações antigas, de antes da sincronização de itens, podem ter os itens só no raw_data.
    const fallback = itensRows.length || itemBusca ? null : extractLicitacaoItens(rawData);

    return {
      licitacao: mapLicitacaoResumo(licitacao),
      itens: fallback && fallback.total
        ? { total: fallback.total, exibidos: fallback.itens.length, origem: 'raw_data', lista: fallback.itens }
        : {
          total: itensResult.count ?? itensRows.length,
          exibidos: itensRows.length,
          lista: itensRows.map((item) => ({ ...item, resultados: resultadosPorItem.get(Number(item.numero_item)) || [] })),
        },
      desdobramentos: desdobramentos.error ? 'indisponível' : desdobramentos.data,
      execucao: execucao.error ? 'indisponível' : execucao.data,
    };
  },
};

// ---------------------------------------------------------------------------
// Atas de registro de preços
// ---------------------------------------------------------------------------

const buscarAtas: McpToolDefinition<McpContext> = {
  name: 'buscar_atas',
  title: 'Buscar atas de registro de preços',
  description: [
    'Busca atas de registro de preços (ARP) do IFRN espelhadas pelo SIAGES.',
    '`busca` procura em número da ata, compra, objeto, itens e fornecedores.',
    '`papel` filtra pela UASG como gerenciadora, participante ou qualquer um dos dois (padrão: qualquer, UASG do campus ativo).',
    'Use `vencendo_em_dias` para alertas de atas perto do fim da vigência.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      busca: { type: 'string', description: 'Texto livre: objeto, item, fornecedor, número.' },
      uasg: { type: 'string', pattern: '^\\d{6}$', description: 'Código UASG. Padrão: campus ativo.' },
      todas_uasgs: { type: 'boolean', description: 'Ignora o filtro de UASG.' },
      papel: { type: 'string', enum: ['gerenciadora', 'participante', 'qualquer'], description: 'Papel da UASG na ata.' },
      somente_vigentes: { type: 'boolean', description: 'Padrão true.' },
      vencendo_em_dias: { type: 'integer', minimum: 1, maximum: 365, description: 'Só atas vigentes que vencem nesse prazo.' },
      ...paginationSchema,
    },
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const todas = readOptionalBoolean(args, 'todas_uasgs') ?? false;
    const uasg = todas ? null : (readUasg(args) ?? await currentCampusUasg(ctx));
    const busca = readOptionalString(args, 'busca', 120);
    const papel = readOptionalString(args, 'papel', 20) ?? 'qualquer';
    if (!['gerenciadora', 'participante', 'qualquer'].includes(papel)) throw new McpToolError('`papel` deve ser gerenciadora, participante ou qualquer.');
    const somenteVigentes = readOptionalBoolean(args, 'somente_vigentes') ?? true;
    const vencendo = readOptionalInteger(args, 'vencendo_em_dias', { min: 1, max: 365 });
    const { limite, pagina, from, to } = paging(args);
    const today = new Date().toISOString().slice(0, 10);

    let query = ctx.userDb
      .from('atas_registro_precos_resumo')
      .select('ata_key,numero_ata,numero_compra,ano_compra,modalidade_nome,unidade_gerenciadora_codigo,unidade_gerenciadora_nome,objeto,data_assinatura,data_vigencia_inicial,data_vigencia_final,total_itens,unidades_participantes,total_unidades_participantes,total_adesoes', { count: 'exact' });

    if (uasg) {
      if (papel === 'gerenciadora') query = query.eq('unidade_gerenciadora_codigo', uasg);
      else if (papel === 'participante') query = query.contains('unidades_participantes', [uasg]);
      else query = query.or(`unidade_gerenciadora_codigo.eq.${uasg},unidades_participantes.cs.{${uasg}}`);
    }
    if (somenteVigentes || vencendo) query = query.gte('data_vigencia_final', today);
    if (vencendo) {
      const limit = new Date(Date.now() + vencendo * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      query = query.lte('data_vigencia_final', `${limit}T23:59:59Z`);
    }
    if (busca) {
      const pattern = toIlikePattern(busca);
      query = query.or(['numero_ata', 'numero_compra', 'objeto', 'unidade_gerenciadora_nome', 'itens_texto_pesquisa'].map((col) => `${col}.ilike.${pattern}`).join(','));
    }

    const { data, error, count } = await query
      .order('data_vigencia_final', { ascending: !!vencendo, nullsFirst: false })
      .range(from, to);
    if (error) throw dbError('as atas', error);

    return {
      filtro_uasg: uasg ?? 'todas',
      papel,
      total: count ?? null,
      pagina,
      limite,
      atas: (data || []).map((row) => ({
        ...row,
        vigente: isAtaVigente(row.data_vigencia_final as string | null, today),
        dias_para_vencer: diasAteVencer(row.data_vigencia_final as string | null),
      })),
    };
  },
};

const detalharAta: McpToolDefinition<McpContext> = {
  name: 'detalhar_ata',
  title: 'Detalhar ata de registro de preços',
  description: [
    'Detalha uma ata pelo `ata_key` (vindo de buscar_atas): itens com fornecedor e valores;',
    'para a UASG informada (padrão: campus ativo), quantidade registrada, saldo para empenho e saldo para adesões (saldo oficial do Compras.gov);',
    'e as notas de empenho já ligadas à ata.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      ata_key: { type: 'string', description: 'Chave da ata, retornada por buscar_atas.' },
      uasg: { type: 'string', pattern: '^\\d{6}$', description: 'UASG para o saldo por item. Padrão: campus ativo.' },
      item: { type: 'string', description: 'Filtra itens por descrição, código ou fornecedor.' },
    },
    required: ['ata_key'],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const ataKey = readRequiredString(args, 'ata_key', 120);
    const uasg = readUasg(args) ?? await currentCampusUasg(ctx);
    const itemBusca = readOptionalString(args, 'item', 120);

    const { data: ata, error } = await ctx.userDb.from('atas_registro_precos_resumo').select('*').eq('ata_key', ataKey).maybeSingle();
    if (error) throw dbError('a ata', error);
    if (!ata) throw new McpToolError(`Ata ${ataKey} não encontrada no SIAGES.`);
    const { raw_data: rawAta, sync_run_id: _sync, itens_texto_pesquisa: _texto, ...ataResumo } = ata as Record<string, unknown>;
    const raw = (rawAta && typeof rawAta === 'object' ? rawAta : {}) as Record<string, unknown>;

    let itensQuery = ctx.userDb
      .from('atas_registro_precos_itens')
      .select('item_key,numero_item,codigo_item,tipo_item,descricao_item,fornecedor_nome,fornecedor_ni,quantidade_homologada,valor_unitario,valor_total')
      .eq('ata_key', ataKey)
      .order('numero_item')
      .limit(MAX_ITENS_DETALHE);
    if (itemBusca) {
      const pattern = toIlikePattern(itemBusca);
      itensQuery = itensQuery.or(['descricao_item', 'codigo_item', 'fornecedor_nome', 'numero_item'].map((col) => `${col}.ilike.${pattern}`).join(','));
    }
    const [{ data: itens, error: itensError }, { data: saldos, error: saldosError }, empenhos] = await Promise.all([
      itensQuery,
      ctx.userDb
        .from('atas_registro_precos_itens_saldo')
        .select('item_key,tipo_unidade,quantidade_registrada,saldo_empenho,saldo_adesoes,aceita_adesao,maximo_adesao,percentual_saldo,valor_saldo')
        .eq('ata_key', ataKey)
        .eq('unidade_codigo', uasg),
      ctx.userDb.rpc('ata_registro_precos_empenhos', { p_ata_key: ataKey }),
    ]);
    if (itensError) throw dbError('os itens da ata', itensError);
    if (saldosError) throw dbError('o saldo da ata', saldosError);
    if (empenhos.error) console.error('Falha ao ler empenhos da ata:', empenhos.error);

    const saldoPorItem = new Map((saldos || []).map((row) => [row.item_key as string, row]));
    return {
      ata: {
        ...ataResumo,
        link_ata_pncp: raw.linkAtaPNCP ?? null,
        link_compra_pncp: raw.linkCompraPNCP ?? null,
        dias_para_vencer: diasAteVencer(ataResumo.data_vigencia_final as string | null),
      },
      uasg_saldo: uasg,
      itens: (itens || []).map((item) => {
        const saldo = saldoPorItem.get(item.item_key as string);
        if (!saldo) return { ...item, saldo_uasg: null };
        const { item_key: _key, ...saldoUasg } = saldo as Record<string, unknown>;
        return { ...item, saldo_uasg: saldoUasg };
      }),
      empenhos: empenhos.error ? 'indisponível' : empenhos.data,
    };
  },
};

// ---------------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------------

const resumoOrcamento: McpToolDefinition<McpContext> = {
  name: 'resumo_orcamento',
  title: 'Resumo do orçamento do campus',
  description: [
    'Resumo orçamentário do campus ativo: planejado (atividades), empenhado, liquidado e pago do exercício (sem cancelados) e restos a pagar.',
    'Pode agrupar por natureza de despesa, componente funcional, plano interno ou origem do recurso.',
    'É um resumo simplificado: o Dashboard do site aplica filtros extras (ex.: separa despesas de pessoal), então valores podem diferir.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      ano: { type: 'integer', minimum: 2000, maximum: 2100, description: 'Ano de emissão dos empenhos do exercício. Padrão: ano atual.' },
      agrupar_por: { type: 'string', enum: [...RESUMO_GROUP_FIELDS], description: 'Detalhamento opcional.' },
      unidade_suap: { type: 'string', description: 'Código da unidade SUAP para filtrar as atividades planejadas.' },
    },
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const ano = readOptionalInteger(args, 'ano', { min: 2000, max: 2100 }) ?? new Date().getUTCFullYear();
    const agrupar = readOptionalString(args, 'agrupar_por', 40);
    if (agrupar && !(RESUMO_GROUP_FIELDS as readonly string[]).includes(agrupar)) {
      throw new McpToolError(`\`agrupar_por\` deve ser um de: ${RESUMO_GROUP_FIELDS.join(', ')}.`);
    }
    const unidade = readOptionalString(args, 'unidade_suap', 40);
    const campus = await currentCampusUasg(ctx);

    const groupCols = 'natureza_despesa,componente_funcional,plano_interno,origem_recurso';
    const [atividades, empenhos] = await Promise.all([
      fetchAllPages((from, to) => {
        let query = ctx.userDb.from('atividades').select(`valor_total,sync_active,suap_unit_code,${groupCols}`).eq('campus_uasg', campus);
        if (unidade) query = query.eq('suap_unit_code', unidade);
        return query.order('id').range(from, to);
      }, 'as atividades'),
      fetchAllPages((from, to) => ctx.userDb
        .from('empenhos')
        .select(`valor,status,tipo,data_empenho,valor_liquidado,valor_liquidado_oficial,valor_pago_oficial,rap_inscrito,rap_a_liquidar,rap_liquidado,rap_pago,${groupCols}`)
        .eq('campus_uasg', campus)
        .order('id')
        .range(from, to), 'os empenhos'),
    ]);

    const resumo = summarizeOrcamento({
      atividades: atividades.rows.filter((row: Record<string, unknown>) => row.sync_active !== false) as never[],
      empenhos: empenhos.rows as never[],
      ano,
      groupBy: (agrupar as ResumoGroupField | null) ?? null,
    });

    return {
      campus_uasg: campus,
      ano,
      unidade_suap: unidade,
      ...resumo,
      ...(atividades.truncated || empenhos.truncated ? { aviso: 'Leitura truncada em 20.000 linhas; totais podem estar incompletos.' } : {}),
    };
  },
};

// ---------------------------------------------------------------------------
// Movimentações por período
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function somar(rows: Row[], key: string) {
  return roundMoney(rows.reduce((acc, row) => acc + toNumber(row[key]), 0));
}

const movimentacoes: McpToolDefinition<McpContext> = {
  name: 'movimentacoes',
  title: 'Movimentações orçamentárias e financeiras do período',
  description: [
    'O que aconteceu num período (padrão: de ontem até hoje, horário de Brasília):',
    'empenhos do campus ativo emitidos/importados ou com operação (reforço, anulação, liquidação) no período;',
    'notas de crédito (descentralizações) do campus emitidas ou importadas no período;',
    'documentos hábeis (NP, RP, OB etc.) emitidos ou importados no período.',
    'Documentos hábeis não têm campus no SIAGES: vêm todos os da organização do usuário.',
    `Período máximo de ${MOVIMENTACOES_MAX_DIAS} dias.`,
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      desde: { type: 'string', format: 'date', description: 'Data inicial AAAA-MM-DD (padrão: ontem).' },
      ate: { type: 'string', format: 'date', description: 'Data final AAAA-MM-DD, inclusiva (padrão: hoje).' },
      limite: { type: 'integer', minimum: 1, maximum: 200, description: 'Máximo de itens por tipo de movimentação (padrão 50).' },
    },
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const { desde, ate } = resolvePeriodo(readOptionalDate(args, 'desde'), readOptionalDate(args, 'ate'));
    if (ate < desde) throw new McpToolError('`ate` deve ser igual ou posterior a `desde`.');
    if (diasEntre(desde, ate) > MOVIMENTACOES_MAX_DIAS) {
      throw new McpToolError(`O período pode ter no máximo ${MOVIMENTACOES_MAX_DIAS} dias.`);
    }
    const limite = readOptionalInteger(args, 'limite', { min: 1, max: 200 }) ?? 50;
    const campus = await currentCampusUasg(ctx);
    const inicioUtc = periodoInicioUtc(desde);

    const [empenhos, ncs, dhs] = await Promise.all([
      // O histórico de operações nem sempre muda updated_at: lê todos os empenhos do campus e filtra aqui.
      fetchAllPages((from, to) => ctx.userDb
        .from('empenhos')
        .select('numero,descricao,valor,status,tipo,favorecido_nome,natureza_despesa,plano_interno,processo,valor_liquidado_oficial,valor_pago_oficial,created_at,data_empenho,historico_operacoes')
        .eq('campus_uasg', campus)
        .order('id')
        .range(from, to), 'os empenhos'),
      fetchAllPages((from, to) => ctx.userDb
        .from('descentralizacoes')
        .select('nota_credito,operacao_tipo,valor,descricao,plano_interno,natureza_despesa,origem_recurso,dimensao,data_emissao,created_at')
        .eq('campus_uasg', campus)
        .or(`data_emissao.gte.${desde},created_at.gte."${inicioUtc}"`)
        .order('id')
        .range(from, to), 'as descentralizações'),
      fetchAllPages((from, to) => ctx.userDb
        .from('documentos_habeis')
        .select('id,doc_tipo,estado,data_emissao,favorecido_nome,favorecido_documento,valor_original,valor_liquidado,valor_pago,empenho_numero,processo,observacao,created_at')
        .or(`data_emissao.gte.${desde},created_at.gte."${inicioUtc}"`)
        .order('id')
        .range(from, to), 'os documentos hábeis'),
    ]);

    const empenhosNoPeriodo = (empenhos.rows as Row[]).flatMap((row) => {
      const operacoes = operacoesNoPeriodo(row.historico_operacoes, desde, ate);
      const motivos = motivosNoPeriodo({ createdAt: row.created_at as string, operacoes: operacoes.length, desde, ate });
      if (!motivos.length) return [];
      return [{
        numero: row.numero,
        motivos,
        favorecido: row.favorecido_nome,
        descricao: row.descricao,
        valor: toNumber(row.valor),
        liquidado_oficial: row.valor_liquidado_oficial === null ? null : toNumber(row.valor_liquidado_oficial),
        pago_oficial: row.valor_pago_oficial === null ? null : toNumber(row.valor_pago_oficial),
        status: row.status,
        tipo: row.tipo,
        natureza_despesa: row.natureza_despesa,
        plano_interno: row.plano_interno,
        processo: row.processo,
        importado_em: toSaoPauloDate(row.created_at as string),
        operacoes_no_periodo: operacoes,
      }];
    });

    const ncsNoPeriodo = (ncs.rows as Row[]).flatMap((row) => {
      const motivos = motivosNoPeriodo({ createdAt: row.created_at as string, emissao: row.data_emissao as string, desde, ate });
      if (!motivos.length) return [];
      return [{ ...row, valor: toNumber(row.valor), motivos, created_at: undefined, importado_em: toSaoPauloDate(row.created_at as string) }];
    });

    const dhsNoPeriodo = (dhs.rows as Row[]).flatMap((row) => {
      const motivos = motivosNoPeriodo({ createdAt: row.created_at as string, emissao: row.data_emissao as string, desde, ate });
      if (!motivos.length) return [];
      return [{
        ...row,
        valor_original: toNumber(row.valor_original),
        valor_liquidado: toNumber(row.valor_liquidado),
        valor_pago: toNumber(row.valor_pago),
        motivos,
        created_at: undefined,
        importado_em: toSaoPauloDate(row.created_at as string),
      }];
    });

    const porTipo = new Map<string, { quantidade: number; valor_original: number }>();
    for (const dh of dhsNoPeriodo) {
      const raw = dh as Row;
      const tipo = String(raw.doc_tipo || (typeof raw.id === 'string' ? raw.id.slice(4, 6) : '') || 'outros');
      const acc = porTipo.get(tipo) ?? { quantidade: 0, valor_original: 0 };
      acc.quantidade += 1;
      acc.valor_original = roundMoney(acc.valor_original + dh.valor_original);
      porTipo.set(tipo, acc);
    }

    const emitidosNoPeriodo = empenhosNoPeriodo.filter((row) => isInPeriodo(row.importado_em, desde, ate));
    const truncado = empenhos.truncated || ncs.truncated || dhs.truncated
      || empenhosNoPeriodo.length > limite || ncsNoPeriodo.length > limite || dhsNoPeriodo.length > limite;

    return {
      campus_uasg: campus,
      periodo: { desde, ate, fuso: 'America/Sao_Paulo' },
      resumo: {
        empenhos: { quantidade: empenhosNoPeriodo.length, novos: emitidosNoPeriodo.length, valor_novos: somar(emitidosNoPeriodo as Row[], 'valor') },
        notas_credito: { quantidade: ncsNoPeriodo.length, valor: somar(ncsNoPeriodo as Row[], 'valor') },
        documentos_habeis: { quantidade: dhsNoPeriodo.length, por_tipo: Object.fromEntries(porTipo) },
      },
      empenhos: empenhosNoPeriodo.slice(0, limite),
      notas_credito: ncsNoPeriodo.slice(0, limite),
      documentos_habeis: dhsNoPeriodo.slice(0, limite),
      observacoes: [
        '"importado no período" quer dizer que o registro chegou ao SIAGES no período; a emissão no SIAFI pode ser anterior.',
        'Documentos hábeis não têm campus no SIAGES; a lista traz os da organização do usuário.',
        ...(truncado ? [`Lista limitada a ${limite} itens por tipo; use \`limite\` ou um período menor para ver mais.`] : []),
      ],
    };
  },
};

export const MCP_TOOLS: McpToolDefinition<McpContext>[] = [
  whoami,
  listarCampi,
  listarLicitacoes,
  detalharLicitacao,
  buscarAtas,
  detalharAta,
  resumoOrcamento,
  movimentacoes,
];
