export type AtaRegistroPrecoRaw = Record<string, unknown>;

export type AtaRegistroPrecoPayload = {
  ata_key: string;
  numero_ata: string;
  numero_compra: string | null;
  ano_compra: number | null;
  modalidade_codigo: string | null;
  modalidade_nome: string | null;
  unidade_gerenciadora_codigo: string;
  unidade_gerenciadora_nome: string | null;
  objeto: string | null;
  data_assinatura: string | null;
  data_vigencia_inicial: string | null;
  data_vigencia_final: string | null;
  raw_data: AtaRegistroPrecoRaw;
};

export type AtaRegistroPrecoItemPayload = {
  item_key: string;
  ata_key: string;
  numero_ata: string;
  unidade_gerenciadora_codigo: string;
  numero_item: string;
  codigo_item: string | null;
  tipo_item: string | null;
  descricao_item: string | null;
  fornecedor_nome: string | null;
  fornecedor_ni: string | null;
  quantidade_homologada: number | null;
  valor_unitario: number | null;
  valor_total: number | null;
  raw_data: AtaRegistroPrecoRaw;
};

export type AtaRegistroPrecoUnidadePayload = {
  unidade_item_key: string;
  item_key: string;
  ata_key: string;
  unidade_codigo: string;
  unidade_nome: string | null;
  quantidade_autorizada: number | null;
  quantidade_utilizada: number | null;
  saldo_quantidade: number | null;
  raw_data: AtaRegistroPrecoRaw;
};

export type AtaRegistroPrecoAdesaoPayload = {
  adesao_key: string;
  item_key: string;
  ata_key: string;
  unidade_codigo: string;
  unidade_nome: string | null;
  quantidade_aderida: number | null;
  valor_aderido: number | null;
  data_adesao: string | null;
  situacao: string | null;
  raw_data: AtaRegistroPrecoRaw;
};

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function firstString(raw: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = raw[key];
    if (value === null || value === undefined) continue;
    const normalized = String(value).trim();
    if (normalized) return normalized;
  }
  return null;
}

function firstNumber(raw: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = raw[key];
    if (value === null || value === undefined) continue;
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    const str = String(value).trim();
    if (!str) continue;
    if (str.includes(',')) {
      const parsed = Number(str.replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(parsed)) return parsed;
    } else {
      const parsed = Number(str);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function firstDate(raw: Record<string, unknown>, keys: string[]) {
  const value = firstString(raw, keys);
  if (!value) return null;
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

export function normalizeAtaUasg(value: unknown) {
  const normalized = String(value ?? '').replace(/\D/g, '');
  return normalized || null;
}

function compactKeyPart(value: unknown, fallback = 'sem-chave') {
  const normalized = String(value ?? '').trim().replace(/\s+/g, '-');
  return normalized || fallback;
}

export function buildAtaKey(unidadeGerenciadoraCodigo: string, numeroAta: string) {
  return `${compactKeyPart(unidadeGerenciadoraCodigo)}-${compactKeyPart(numeroAta)}`;
}

export function buildAtaItemKey(ataKey: string, raw: AtaRegistroPrecoRaw) {
  const row = asRecord(raw);
  return [
    ataKey,
    compactKeyPart(firstString(row, ['numeroItem', 'numero_item', 'item'])),
    compactKeyPart(firstString(row, ['codigoItem', 'codigo_item', 'codItemCatalogo']), 'sem-codigo'),
    compactKeyPart(firstString(row, ['niFornecedor', 'ni_fornecedor', 'cnpjFornecedor']), 'sem-fornecedor'),
  ].join('-');
}

export function buildAtaUnidadeItemKey(itemKey: string, unidadeCodigo: string) {
  return `${itemKey}-${compactKeyPart(unidadeCodigo)}`;
}

export function buildAtaAdesaoKey(itemKey: string, raw: AtaRegistroPrecoRaw, unidadeCodigo: string) {
  const row = asRecord(raw);
  return [
    itemKey,
    compactKeyPart(unidadeCodigo),
    compactKeyPart(firstString(row, ['numeroAdesao', 'numero_adesao', 'idAdesao']), 'sem-adesao'),
    compactKeyPart(firstString(row, ['dataAdesao', 'data_adesao', 'dataAtualizacao']), 'sem-data'),
  ].join('-');
}

export function mapAtaRegistroPreco(raw: AtaRegistroPrecoRaw): AtaRegistroPrecoPayload {
  const row = asRecord(raw);
  const unidadeGerenciadoraCodigo = normalizeAtaUasg(firstString(row, [
    'codigoUnidadeGerenciadora',
    'unidadeGerenciadora',
    'codigo_unidade_gerenciadora',
    'unidade_gerenciadora',
  ]));
  const numeroAta = firstString(row, ['numeroAtaRegistroPreco', 'numeroAta', 'numero_ata', 'numeroAtaCompra']);

  if (!unidadeGerenciadoraCodigo) throw new Error('Ata sem unidade gerenciadora.');
  if (!numeroAta) throw new Error('Ata sem numero.');

  return {
    ata_key: buildAtaKey(unidadeGerenciadoraCodigo, numeroAta),
    numero_ata: numeroAta,
    numero_compra: firstString(row, ['numeroCompra', 'numero_compra']),
    ano_compra: firstNumber(row, ['anoCompra', 'ano_compra']),
    modalidade_codigo: firstString(row, ['codigoModalidadeCompra', 'modalidadeCodigo', 'codigo_modalidade_compra']),
    modalidade_nome: firstString(row, ['nomeModalidadeCompra', 'modalidadeNome', 'modalidade_nome']),
    unidade_gerenciadora_codigo: unidadeGerenciadoraCodigo,
    unidade_gerenciadora_nome: firstString(row, ['nomeUnidadeGerenciadora', 'nome_unidade_gerenciadora']),
    objeto: firstString(row, ['objeto', 'objetoCompra', 'descricaoObjeto']),
    data_assinatura: firstDate(row, ['dataAssinatura', 'data_assinatura']),
    data_vigencia_inicial: firstDate(row, ['dataVigenciaInicial', 'data_vigencia_inicial']),
    data_vigencia_final: firstDate(row, ['dataVigenciaFinal', 'data_vigencia_final']),
    raw_data: raw,
  };
}

export function mapAtaRegistroPrecoItem(raw: AtaRegistroPrecoRaw, ata: Pick<AtaRegistroPrecoPayload, 'ata_key' | 'numero_ata' | 'unidade_gerenciadora_codigo'>): AtaRegistroPrecoItemPayload {
  const row = asRecord(raw);
  const numeroItem = firstString(row, ['numeroItem', 'numero_item', 'item']);
  if (!numeroItem) throw new Error(`Item de ata ${ata.ata_key} sem numero.`);

  const rawNumeroAta = firstString(row, ['numeroAtaRegistroPreco', 'numeroAta', 'numero_ata']);
  if (rawNumeroAta && rawNumeroAta !== ata.numero_ata) {
    throw new Error(`Item com numero de ata divergente (${rawNumeroAta}) da ata ${ata.numero_ata}.`);
  }

  return {
    item_key: buildAtaItemKey(ata.ata_key, raw),
    ata_key: ata.ata_key,
    numero_ata: ata.numero_ata,
    unidade_gerenciadora_codigo: ata.unidade_gerenciadora_codigo,
    numero_item: numeroItem,
    codigo_item: firstString(row, ['codigoItem', 'codigo_item', 'codItemCatalogo']),
    tipo_item: firstString(row, ['tipoItem', 'tipo_item', 'materialOuServico']),
    descricao_item: firstString(row, ['descricaoItem', 'descricao_item', 'nomeItem', 'descricao']),
    fornecedor_nome: firstString(row, ['nomeFornecedor', 'fornecedorNome', 'nome_fornecedor', 'nomeRazaoSocialFornecedor']),
    fornecedor_ni: firstString(row, ['niFornecedor', 'ni_fornecedor', 'cnpjFornecedor']),
    quantidade_homologada: firstNumber(row, ['quantidadeHomologada', 'quantidade_homologada', 'quantidadeHomologadaItem', 'quantidadeHomologadaVencedor', 'quantidade']),
    valor_unitario: firstNumber(row, ['valorUnitario', 'valor_unitario', 'valorUnitarioHomologado']),
    valor_total: firstNumber(row, ['valorTotal', 'valor_total', 'valorTotalHomologado']),
    raw_data: raw,
  };
}

export function mapAtaRegistroPrecoUnidade(raw: AtaRegistroPrecoRaw, item: Pick<AtaRegistroPrecoItemPayload, 'item_key' | 'ata_key'>): AtaRegistroPrecoUnidadePayload {
  const row = asRecord(raw);
  const unidadeCodigo = normalizeAtaUasg(firstString(row, ['codigoUnidade', 'unidade', 'codigo_uasg', 'codigoUasg']));
  if (!unidadeCodigo) throw new Error(`Unidade participante sem codigo para item ${item.item_key}.`);

  // A API de ARP devolve quantidadeRegistrada e saldoRemanejamentoEmpenho; os demais nomes sao legados.
  const registrada = firstNumber(row, ['quantidadeRegistrada', 'quantidadeAutorizada', 'quantidade_autorizada', 'quantidade']);
  const saldo = firstNumber(row, ['saldoRemanejamentoEmpenho', 'saldoQuantidade', 'saldo_quantidade', 'saldo']);
  const utilizadaInformada = firstNumber(row, ['quantidadeUtilizada', 'quantidade_utilizada']);
  const utilizada = utilizadaInformada ?? (registrada !== null && saldo !== null ? Math.max(registrada - saldo, 0) : null);

  return {
    unidade_item_key: buildAtaUnidadeItemKey(item.item_key, unidadeCodigo),
    item_key: item.item_key,
    ata_key: item.ata_key,
    unidade_codigo: unidadeCodigo,
    unidade_nome: firstString(row, ['nomeUnidade', 'nome_uasg', 'nomeUasg']),
    quantidade_autorizada: registrada,
    quantidade_utilizada: utilizada,
    saldo_quantidade: saldo,
    raw_data: raw,
  };
}

/**
 * A consulta de unidades por item nao filtra fornecedor. Quando o item tem mais de um fornecedor
 * (cadastro de reserva), so aceita a linha da unidade cujo campo "fornecedor" comeca pelo CNPJ do item.
 */
export function unidadePertenceAoFornecedor(raw: AtaRegistroPrecoRaw, fornecedorNi: string | null | undefined) {
  const itemNi = String(fornecedorNi ?? '').replace(/\D/g, '');
  const fornecedor = String(asRecord(raw).fornecedor ?? '').trim();
  if (!itemNi || !fornecedor) return true;
  const unidadeNi = fornecedor.split('-')[0].replace(/\D/g, '');
  return !unidadeNi || unidadeNi === itemNi;
}

export function mapAtaRegistroPrecoAdesao(raw: AtaRegistroPrecoRaw, item: Pick<AtaRegistroPrecoItemPayload, 'item_key' | 'ata_key'>): AtaRegistroPrecoAdesaoPayload {
  const row = asRecord(raw);
  const unidadeCodigo = normalizeAtaUasg(firstString(row, ['codigoUnidade', 'unidade', 'codigo_uasg', 'codigoUasg']));
  if (!unidadeCodigo) throw new Error(`Adesao sem unidade para item ${item.item_key}.`);

  return {
    adesao_key: buildAtaAdesaoKey(item.item_key, raw, unidadeCodigo),
    item_key: item.item_key,
    ata_key: item.ata_key,
    unidade_codigo: unidadeCodigo,
    unidade_nome: firstString(row, ['nomeUnidade', 'nome_uasg', 'nomeUasg']),
    quantidade_aderida: firstNumber(row, ['quantidadeAderida', 'quantidade_aderida', 'quantidade']),
    valor_aderido: firstNumber(row, ['valorAderido', 'valor_aderido', 'valorTotal']),
    data_adesao: firstDate(row, ['dataAdesao', 'data_adesao', 'dataAtualizacao']),
    situacao: firstString(row, ['situacao', 'situacaoAdesao', 'nomeSituacao']),
    raw_data: raw,
  };
}

function isoDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Janelas de vigencia inicial (a API de ARP aceita no maximo 365 dias por consulta),
 * da mais recente para a mais antiga, cobrindo `years` anos ate `today`.
 */
export function buildVigenciaWindows(today = new Date(), years = 2) {
  const windows: Array<{ dataInicial: string; dataFinal: string }> = [];
  let end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  for (let index = 0; index < years; index += 1) {
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 364);
    windows.push({ dataInicial: isoDateOnly(start), dataFinal: isoDateOnly(end) });
    end = new Date(start);
    end.setUTCDate(end.getUTCDate() - 1);
  }
  return windows;
}

export function isAtaVigente(dataVigenciaFinal: string | null | undefined, today = isoDateOnly(new Date())) {
  if (!dataVigenciaFinal) return true;
  return dataVigenciaFinal.slice(0, 10) >= today;
}

/**
 * Escolhe as proximas UASGs do rodizio: primeiro as que nunca rodaram, depois as de execucao mais antiga.
 */
export function pickRotationUasgs(
  catalog: string[],
  recentRuns: Array<{ started_at: string; unidade_codigos: string[] | null }>,
  batchSize: number,
) {
  const lastRun = new Map<string, string>();
  for (const run of recentRuns) {
    for (const codigo of run.unidade_codigos ?? []) {
      const previous = lastRun.get(codigo);
      if (!previous || run.started_at > previous) lastRun.set(codigo, run.started_at);
    }
  }
  return catalog
    .map((codigo, index) => ({ codigo, index, last: lastRun.get(codigo) ?? '' }))
    .sort((a, b) => (a.last === b.last ? a.index - b.index : a.last < b.last ? -1 : 1))
    .slice(0, Math.max(1, batchSize))
    .map((entry) => entry.codigo);
}

/**
 * Fila de leitura dos saldos: item nunca lido primeiro, depois o de leitura mais antiga. Sem isso, uma ata
 * grande lia sempre os primeiros itens e o fim da lista ficava parado.
 */
export function ordenarPorSaldoMaisAntigo<T extends { item_key: string }>(itens: T[], lidoEm: Map<string, string>): T[] {
  return itens
    .map((item, index) => ({ item, index, lido: Date.parse(lidoEm.get(item.item_key) ?? '') || 0 }))
    .sort((a, b) => a.lido - b.lido || a.index - b.index)
    .map((entry) => entry.item);
}

export type EsferaCodigo = 'F' | 'E' | 'M' | 'D';

export type AtaCaronaItem = {
  chave: string;
  numeroAta: string;
  unidadeGerenciadoraCodigo: string;
  unidadeGerenciadoraNome: string | null;
  orgaoGerenciadorCnpj?: string | null;
  esfera?: EsferaCodigo | null;
  numeroItem: string;
  codigoItem: string | null;
  descricaoItem: string | null;
  fornecedorNome: string | null;
  fornecedorNi: string | null;
  valorUnitario: number | null;
  quantidadeHomologada: number | null;
  maximoAdesao: number | null;
  dataVigenciaFinal: string | null;
  vigente: boolean;
  linkAtaPncp: string | null;
};

/** Extrai o CNPJ (14 digitos) do orgao gerenciador a partir do numero de controle PNCP da ata ou compra. */
export function extractOrgaoCnpjFromPncp(value: string | null | undefined): string | null {
  const match = String(value ?? '').trim().match(/^(\d{14})(?:-|$)/);
  return match ? match[1] : null;
}

/** Normaliza o codigo oficial de esfera retornado por Compras.gov.br (`esfera`) ou PNCP (`esferaId`). */
export function normalizeEsferaCodigo(value: unknown): EsferaCodigo | null {
  const normalized = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (normalized === 'F' || normalized === 'FEDERAL') return 'F';
  if (normalized === 'E' || normalized === 'ESTADUAL') return 'E';
  if (normalized === 'M' || normalized === 'MUNICIPAL') return 'M';
  if (normalized === 'D' || normalized === 'DISTRITAL') return 'D';
  return null;
}

/**
 * Lei 14.133/2021, art. 86, paragrafo 8o: veda a orgaos e entidades da Administracao Publica federal
 * a adesao (carona) a atas gerenciadas por orgaos estaduais, distritais ou municipais.
 * Mantem estritamente itens cuja esfera oficial foi confirmada como Federal ('F').
 */
export function filtrarCaronaFederal(
  itens: AtaCaronaItem[],
  resolveEsfera: (item: AtaCaronaItem) => EsferaCodigo | null,
): AtaCaronaItem[] {
  const federais: AtaCaronaItem[] = [];
  for (const item of itens) {
    if (resolveEsfera(item) === 'F') {
      federais.push({ ...item, esfera: 'F' });
    }
  }
  return federais;
}

function normalizeTexto(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Todas as palavras precisam aparecer na descricao, sem diferenca de acento ou maiusculas.
 * A API quebra palavras no meio ("cade iras"), entao palavras longas tambem sao procuradas sem os espacos.
 */
export function descricaoContemTermos(descricao: string | null | undefined, termos: string[]) {
  const texto = normalizeTexto(descricao ?? '');
  const semEspacos = texto.replace(/\s+/g, '');
  return termos
    .map((termo) => normalizeTexto(termo).trim())
    .filter(Boolean)
    .every((termo) => texto.includes(termo) || (termo.length >= 5 && semEspacos.includes(termo)));
}

/** Item de ata de qualquer orgao (consulta por codigo CATMAT/CATSER), para a busca de adesao (carona). */
export function mapAtaCaronaItem(raw: AtaRegistroPrecoRaw, today = isoDateOnly(new Date())): AtaCaronaItem | null {
  const row = asRecord(raw);
  if (row.itemExcluido === true) return null;
  const numeroAta = firstString(row, ['numeroAtaRegistroPreco', 'numeroAta']);
  const gerenciadora = normalizeAtaUasg(firstString(row, ['codigoUnidadeGerenciadora', 'unidadeGerenciadora']));
  const numeroItem = firstString(row, ['numeroItem', 'numero_item']);
  if (!numeroAta || !gerenciadora || !numeroItem) return null;
  const dataVigenciaFinal = firstString(row, ['dataVigenciaFinal']);
  const fornecedorNi = firstString(row, ['niFornecedor', 'cnpjFornecedor']);
  const numeroControle = firstString(row, ['numeroControlePncpAta']);
  const numeroControleCompra = firstString(row, ['numeroControlePncpCompra']);
  const orgaoGerenciadorCnpj = extractOrgaoCnpjFromPncp(numeroControle)
    ?? extractOrgaoCnpjFromPncp(numeroControleCompra);
  return {
    chave: [gerenciadora, numeroAta, numeroItem, fornecedorNi ?? ''].join('|'),
    numeroAta,
    unidadeGerenciadoraCodigo: gerenciadora,
    unidadeGerenciadoraNome: firstString(row, ['nomeUnidadeGerenciadora']),
    orgaoGerenciadorCnpj,
    numeroItem,
    codigoItem: firstString(row, ['codigoItem']),
    descricaoItem: firstString(row, ['descricaoItem', 'nomeItem']),
    fornecedorNome: firstString(row, ['nomeRazaoSocialFornecedor', 'nomeFornecedor']),
    fornecedorNi,
    valorUnitario: firstNumber(row, ['valorUnitario']),
    quantidadeHomologada: firstNumber(row, ['quantidadeHomologadaItem', 'quantidadeHomologadaVencedor']),
    maximoAdesao: firstNumber(row, ['maximoAdesao']),
    dataVigenciaFinal: dataVigenciaFinal ? dataVigenciaFinal.slice(0, 10) : null,
    vigente: isAtaVigente(dataVigenciaFinal, today),
    linkAtaPncp: numeroControle ? buildPncpAtaLink(numeroControle) : null,
  };
}

export type AtaAdesaoItemConsulta = {
  aceitaAdesao: boolean | null;
  qtdLimiteAdesao: number | null;
  saldoAdesoes: number | null;
  dataHoraAtualizacao: string | null;
};

function firstBoolean(raw: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'boolean') return value;
    if (value === null || value === undefined) continue;
    const normalized = String(value).trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return null;
}

/**
 * Extrai os tres dados de adesao (aceitaAdesao, qtdLimiteAdesao e saldoAdesoes) a partir das linhas
 * devolvidas por /modulo-arp/3_consultarUnidadesItem. Como esses campos sao do item inteiro (repetidos
 * em todas as unidades), prefere a primeira unidade pertencente ao fornecedor do item.
 */
export function extractAdesaoItemFromUnidades(
  rows: AtaRegistroPrecoRaw[],
  fornecedorNi?: string | null,
): AtaAdesaoItemConsulta {
  const candidates = rows.map((row) => asRecord(row));
  const match = candidates.find((row) => unidadePertenceAoFornecedor(row, fornecedorNi)) ?? candidates[0];
  if (!match) {
    return {
      aceitaAdesao: null,
      qtdLimiteAdesao: null,
      saldoAdesoes: null,
      dataHoraAtualizacao: null,
    };
  }
  return {
    aceitaAdesao: firstBoolean(match, ['aceitaAdesao', 'aceita_adesao']),
    qtdLimiteAdesao: firstNumber(match, ['qtdLimiteAdesao', 'qtd_limite_adesao']),
    saldoAdesoes: firstNumber(match, ['saldoAdesoes', 'saldo_adesoes']),
    dataHoraAtualizacao: firstString(match, ['dataHoraAtualizacao', 'data_hora_atualizacao']),
  };
}

/** "10877412000168-1-000077/2026-000001" -> https://pncp.gov.br/app/atas/10877412000168/2026/77/1 */
export function buildPncpAtaLink(numeroControlePncpAta: string) {
  const match = numeroControlePncpAta.match(/^(\d{14})-\d+-(\d+)\/(\d{4})-(\d+)$/);
  if (!match) return null;
  const [, cnpj, sequencial, ano, ata] = match;
  return `https://pncp.gov.br/app/atas/${cnpj}/${ano}/${Number(sequencial)}/${Number(ata)}`;
}
