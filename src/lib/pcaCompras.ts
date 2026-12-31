export type PcaRaw = Record<string, unknown>;

export type PcaFonteDados = 'pncp+pgc' | 'pncp' | 'pgc';

export type PcaUnidadePncp = {
  orgao: string;
  anoPca: number;
  codigoUasg: string;
  nomeUnidade: string | null;
  sequencialPca: number;
  numeroControlePncp: string | null;
  quantidadeItens: number;
  valorTotal: number;
  dataPublicacaoPncp: string | null;
  dataAtualizacao: string | null;
  dataAtualizacaoGlobalPca: string | null;
  urlPncp: string;
};

export type PcaOrigensResumo = {
  pncpItensCount: number;
  pgcBrutoCount: number;
  pgcDeduplicadoCount: number;
  itensEnriquecidosCount: number;
  itensSomentePncpCount: number;
  itensSomentePgcCount: number;
};

export type PcaItem = {
  key: string;
  fonte: PcaFonteDados;
  codigoUasg: string;
  nomeUasg: string | null;
  orgao: string;
  numeroArtefato: number;
  anoArtefato: number;
  descricaoArtefato: string;
  codigoEstadoArtefato: number | null;
  codigoCategoriaArtefato: number | null;
  ordemDfd: number | null;
  descricaoObjetoDfd: string | null;
  nivelPrioridadeDfd: number | null;
  codigoAreaDfd: string | null;
  dataPrevistaFormalizacaoDemanda: string | null;
  tipoItem: 'M' | 'S' | null;
  categoriaItemPca: string | null;
  itemSustentavel: boolean;
  codigoGrupoMaterial: number | null;
  nomeGrupoMaterial: string | null;
  codigoClasseMaterial: number | null;
  nomeClasseMaterial: string | null;
  codigoPdmMaterial: number | null;
  nomePdmMaterial: string | null;
  codigoSecaoServico: number | null;
  nomeSecaoServico: string | null;
  codigoDivisaoServico: number | null;
  nomeDivisaoServico: string | null;
  codigoGrupoServico: number | null;
  nomeGrupoServico: string | null;
  codigoClasseServico: number | null;
  nomeClasseServico: string | null;
  codigoSubclasseServico: number | null;
  nomeSubclasseServico: string | null;
  classificacaoSuperiorCodigo: string | null;
  classificacaoSuperiorNome: string | null;
  codigoItemCatalogo: string | null;
  descricaoItemCatalogo: string | null;
  siglaUnidadeFornecimento: string | null;
  nomeUnidadeFornecimento: string | null;
  quantidadeItem: number | null;
  valorUnitarioItem: number | null;
  valorTotalItem: number | null;
  valorOrcamentoExercicio: number | null;
  tituloProjetoCompra: string | null;
  descricaoProjetoCompra: string | null;
  grupoContratacaoCodigo: string | null;
  grupoContratacaoNome: string | null;
  unidadeRequisitante: string | null;
  anoPcaProjetoCompra: number;
  dataDesejada: string | null;
  dataInclusaoPncp: string | null;
  dataInicioProcessoCompra: string | null;
  dataFimProcessoCompra: string | null;
  duracaoProcessoCompra: number | null;
  numeroItemPncp: number | null;
  sequencialPcaPncp: number | null;
  numeroControlePncp: string | null;
  urlPncp: string | null;
  statusContratacaoExecucao: number | null;
  dataHoraPublicacaoPncp: string | null;
  dataHoraAtualizacaoItem: string | null;
};

export type PcaAgregacao = {
  orgao: string;
  ano: number;
  poder: string | null;
  esfera: string | null;
  quantidadeTotalItens: number;
  valorTotalEstimado: number;
  dataHoraPublicacaoPncp: string | null;
  dataHoraAtualizacao: string | null;
};

export type PcaContratacao = {
  key: string;
  fontes: PcaFonteDados;
  codigoUasg: string;
  nomeUasg: string | null;
  anoPca: number;
  numeroArtefato: number;
  anoArtefato: number;
  descricaoArtefato: string;
  grupoContratacaoCodigo: string | null;
  grupoContratacaoNome: string | null;
  tituloProjetoCompra: string | null;
  descricaoProjetoCompra: string | null;
  descricaoObjetoDfd: string | null;
  codigoAreaDfd: string | null;
  nivelPrioridadeDfd: number | null;
  tipoPredominante: 'Material' | 'Serviço' | 'Misto';
  categoriasPca: string[];
  unidadesRequisitantes: string[];
  classificacoesSuperiores: string[];
  itensCount: number;
  itensSustentaveisCount: number;
  valorTotalEstimado: number;
  valorOrcamentoExercicio: number;
  dataPrevistaFormalizacao: string | null;
  dataDesejada: string | null;
  dataInicioProcessoCompra: string | null;
  dataFimProcessoCompra: string | null;
  duracaoDias: number | null;
  statusContratacaoExecucao: number | null;
  dataPublicacaoPncp: string | null;
  dataUltimaAtualizacao: string | null;
  numeroControlePncp: string | null;
  urlPncp: string | null;
  codigosCatalogo: string[];
  pdms: string[];
  itens: PcaItem[];
};

export type PcaOportunidadeConjunta = {
  key: string;
  tipoItem: 'Material' | 'Serviço';
  codigoGrupoOuPdm: string;
  nomeGrupoOuPdm: string;
  campi: Array<{
    codigoUasg: string;
    nomeUasg: string | null;
    valorTotal: number;
    quantidadeTotal: number;
    artefatos: string[];
  }>;
  totalCampi: number;
  valorTotalCombinado: number;
  quantidadeTotalCombinada: number;
};

export type PcaCampusResumoRede = {
  codigoUasg: string;
  nomeUasg: string | null;
  contratacoesCount: number;
  itensCount: number;
  valorTotalEstimado: number;
  valorOrcamentoExercicio: number;
  numeroControlePncp: string | null;
  urlPncp: string | null;
};

export type PcaEstagioCiclo =
  | 'contrato'
  | 'ata'
  | 'pregao-homologado'
  | 'pregao-andamento'
  | 'irp'
  | 'atendimento-parcial'
  | 'atrasado'
  | 'planejado';

export type PcaMatchIrp = {
  key: string;
  numeroIrp: string;
  contratacao: string | null;
  situacao: string | null;
  titulo: string | null;
  motivo: string;
};

export type PcaMatchPregao = {
  numeroControlePncp: string;
  numeroCompra: string | null;
  anoCompra: number;
  objeto: string | null;
  valorEstimado: number | null;
  valorHomologado: number | null;
  srp: boolean | null;
  codigosEmComum: string[];
  motivo: string;
};

export type PcaMatchAta = {
  ataKey: string;
  numeroAta: string;
  numeroCompra: string | null;
  anoCompra: number | null;
  objeto: string | null;
  vigenciaFinal: string | null;
  codigosEmComum: string[];
  motivo: string;
};

export type PcaMatchContrato = {
  id: string;
  numero: string;
  fornecedorNome: string | null;
  objeto: string | null;
  valorGlobal: number | null;
  vigenciaFim: string | null;
  licitacaoNumero: string | null;
  motivo: string;
};

export type PcaContratacaoCruzada = PcaContratacao & {
  estagio: PcaEstagioCiclo;
  vinculoOficial: boolean;
  itensAtendidosCount: number;
  itensAtendidosKeys: string[];
  valorItensAtendidos: number;
  diasParaInicio: number | null;
  diasParaFim: number | null;
  irps: PcaMatchIrp[];
  pregoes: PcaMatchPregao[];
  atas: PcaMatchAta[];
  contratos: PcaMatchContrato[];
};

function asRecord(value: unknown): PcaRaw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as PcaRaw) : {};
}

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function cleanStr(value: unknown): string | null {
  const s = str(value);
  if (!s || s === '-' || s === '—') return null;
  return s;
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const parsed = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function dateOnly(value: unknown): string | null {
  const raw = str(value);
  if (!raw) return null;
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

export function normalizePcaText(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCatalogoCode(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const digits = String(value).trim().replace(/^0+(?=\d)/, '');
  return digits || null;
}

export function normalizeContratacaoKey(value: string | null | undefined): string | null {
  const raw = cleanStr(value);
  if (!raw) return null;
  // Normaliza formatos como "158366-00029/2026" ou "158366-29/2026" para "158366-29/2026"
  const match = raw.match(/^(\d{6})\s*[-/]\s*0*(\d+)\s*\/\s*(\d{4})$/);
  if (match) {
    return `${match[1]}-${Number(match[2])}/${match[3]}`;
  }
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function normalizeLicitacaoNumeroAno(
  numero: string | null | undefined,
  anoFallback?: number | null,
): string | null {
  const raw = cleanStr(numero);
  if (!raw) return null;

  const fullMatch = raw.match(/(\d+)\s*\/\s*(\d{4})$/);
  if (fullMatch) {
    return `${Number(fullMatch[1])}/${fullMatch[2]}`;
  }

  const onlyDigits = raw.replace(/\D/g, '');
  if (onlyDigits && anoFallback && Number.isInteger(anoFallback)) {
    return `${Number(onlyDigits)}/${anoFallback}`;
  }
  return null;
}

export type PcaModalidadeGrupo = 'pregao' | 'dispensa' | 'inexigibilidade' | 'concorrencia' | 'outra';

export function normalizeModalidadeGrupo(modalidade: string | null | undefined): PcaModalidadeGrupo | null {
  const norm = normalizePcaText(modalidade);
  if (!norm) return null;
  if (norm.includes('pregao')) return 'pregao';
  if (norm.includes('dispensa')) return 'dispensa';
  if (norm.includes('inexig')) return 'inexigibilidade';
  if (norm.includes('concorrencia')) return 'concorrencia';
  return 'outra';
}

export function buildPncpPcaUrl(orgao: string, ano: number, sequencialPca: number): string {
  const cnpj = String(orgao).replace(/\D/g, '');
  return `https://pncp.gov.br/app/pca/${cnpj}/${ano}/${sequencialPca}`;
}

export function parseGrupoContratacaoArtefato(
  grupoContratacaoCodigo: string | null | undefined,
  fallbackAno: number,
): { numeroArtefato: number; anoArtefato: number; descricaoArtefato: string } | null {
  const raw = cleanStr(grupoContratacaoCodigo);
  if (!raw) return null;

  // Formatos usuais no PNCP: "158366-29/2026" ou "29/2026"
  const match = raw.match(/(?:^|\D)(\d+)\s*\/\s*(\d{4})$/);
  if (!match) return null;
  const numeroArtefato = Number(match[1]);
  const anoArtefato = Number(match[2]) || fallbackAno;
  if (!Number.isFinite(numeroArtefato)) return null;
  return {
    numeroArtefato,
    anoArtefato,
    descricaoArtefato: `${numeroArtefato}/${anoArtefato}`,
  };
}

export function mapPncpUnidadePca(input: unknown): PcaUnidadePncp | null {
  const raw = asRecord(input);
  const orgao = str(raw.cnpj)?.replace(/\D/g, '') ?? null;
  const codigoUasg = str(raw.codigoUnidade);
  const anoPca = num(raw.anoPca);
  const sequencialPca = num(raw.sequencialPca);
  if (!orgao || !codigoUasg || anoPca === null || sequencialPca === null) return null;

  return {
    orgao,
    anoPca,
    codigoUasg,
    nomeUnidade: cleanStr(raw.nomeUnidade),
    sequencialPca,
    numeroControlePncp: cleanStr(raw.numeroControlePNCP),
    quantidadeItens: num(raw.quantidade) ?? 0,
    valorTotal: num(raw.valorTotal) ?? 0,
    dataPublicacaoPncp: str(raw.dataPublicacaoPncp),
    dataAtualizacao: str(raw.dataAtualizacao),
    dataAtualizacaoGlobalPca: str(raw.dataAtualizacaoGlobalPCA),
    urlPncp: buildPncpPcaUrl(orgao, anoPca, sequencialPca),
  };
}

function inferTipoItemFromPncp(raw: PcaRaw): 'M' | 'S' | null {
  const classifId = num(raw.classificacaoCatalogoId);
  if (classifId === 1) return 'M';
  if (classifId === 2) return 'S';

  const catNorm = normalizePcaText(str(raw.nomeClassificacao) ?? str(raw.categoriaItemPcaNome));
  if (!catNorm) return null;
  if (catNorm.includes('material')) return 'M';
  if (
    catNorm.includes('servic') ||
    catNorm.includes('obra') ||
    catNorm.includes('locac') ||
    catNorm.includes('tic') ||
    catNorm.includes('engenharia')
  ) {
    return 'S';
  }
  return null;
}

export function mapPncpPcaItem(input: unknown, unidade?: PcaUnidadePncp | null): PcaItem | null {
  const raw = asRecord(input);
  const orgao = (str(raw.cnpj) ?? unidade?.orgao ?? '').replace(/\D/g, '');
  const codigoUasg = str(raw.codigoUnidade) ?? unidade?.codigoUasg ?? null;
  const anoPca = num(raw.anoPca) ?? unidade?.anoPca ?? null;
  const numeroItem = num(raw.numeroItem);
  if (!orgao || !codigoUasg || anoPca === null || numeroItem === null) return null;

  const grupoContratacaoCodigo = cleanStr(raw.grupoContratacaoCodigo);
  const grupoContratacaoNome = cleanStr(raw.grupoContratacaoNome);
  const parsedArtefato = parseGrupoContratacaoArtefato(grupoContratacaoCodigo, anoPca);
  const numeroArtefato = parsedArtefato?.numeroArtefato ?? 0;
  const anoArtefato = parsedArtefato?.anoArtefato ?? anoPca;
  const descricaoArtefato = parsedArtefato?.descricaoArtefato ?? `Sem grupo/${anoPca}`;

  const tipoItem = inferTipoItemFromPncp(raw);
  const categoriaItemPca =
    cleanStr(raw.categoriaItemPcaNome) ??
    cleanStr(raw.nomeClassificacao) ??
    (tipoItem === 'S' ? 'Serviço' : tipoItem === 'M' ? 'Material' : null);

  const classificacaoSuperiorCodigo = cleanStr(raw.classificacaoSuperiorCodigo);
  const classificacaoSuperiorNome = cleanStr(raw.classificacaoSuperiorNome);
  const classificacaoSuperiorNum = num(classificacaoSuperiorCodigo);
  const pdmCodigo = num(raw.pdmCodigo);
  const pdmDescricao = cleanStr(raw.pdmDescricao);
  const codigoItemCatalogo = cleanStr(raw.codigoItem);
  const descricaoItemCatalogo = cleanStr(raw.descricao) ?? pdmDescricao ?? classificacaoSuperiorNome;

  const sequencialPcaPncp = num(raw.sequencialPca) ?? unidade?.sequencialPca ?? null;
  const numeroControlePncp = cleanStr(raw.numeroControlePNCP) ?? unidade?.numeroControlePncp ?? null;
  const urlPncp =
    sequencialPcaPncp !== null
      ? buildPncpPcaUrl(orgao, anoPca, sequencialPcaPncp)
      : unidade?.urlPncp ?? null;

  const quantidadeRaw = num(raw.quantidade);
  const valorUnitarioRaw = num(raw.valorUnitario);
  const valorTotalRaw = num(raw.valorTotal);
  const valorOrcamentoRaw = num(raw.valorOrcamentoExercicio);

  return {
    key: `${codigoUasg}-${anoPca}-pncp-${numeroItem}`,
    fonte: 'pncp',
    codigoUasg,
    nomeUasg: cleanStr(raw.nomeUnidade) ?? unidade?.nomeUnidade ?? null,
    orgao,
    numeroArtefato,
    anoArtefato,
    descricaoArtefato,
    codigoEstadoArtefato: null,
    codigoCategoriaArtefato: num(raw.categoriaItemPcaid) ?? num(raw.categoriaItemPcaId),
    ordemDfd: numeroItem,
    descricaoObjetoDfd: grupoContratacaoNome,
    nivelPrioridadeDfd: null,
    codigoAreaDfd: null,
    dataPrevistaFormalizacaoDemanda: null,
    tipoItem,
    categoriaItemPca,
    itemSustentavel: false,
    codigoGrupoMaterial: null,
    nomeGrupoMaterial: null,
    codigoClasseMaterial: tipoItem === 'M' ? classificacaoSuperiorNum : null,
    nomeClasseMaterial: tipoItem === 'M' ? classificacaoSuperiorNome : null,
    codigoPdmMaterial: pdmCodigo,
    nomePdmMaterial: pdmDescricao,
    codigoSecaoServico: null,
    nomeSecaoServico: null,
    codigoDivisaoServico: null,
    nomeDivisaoServico: null,
    codigoGrupoServico: null,
    nomeGrupoServico: null,
    codigoClasseServico: tipoItem === 'S' ? classificacaoSuperiorNum : null,
    nomeClasseServico: tipoItem === 'S' ? classificacaoSuperiorNome : null,
    codigoSubclasseServico: null,
    nomeSubclasseServico: null,
    classificacaoSuperiorCodigo,
    classificacaoSuperiorNome,
    codigoItemCatalogo,
    descricaoItemCatalogo,
    siglaUnidadeFornecimento: cleanStr(raw.unidadeFornecimento),
    nomeUnidadeFornecimento: cleanStr(raw.unidadeFornecimento),
    quantidadeItem: quantidadeRaw,
    valorUnitarioItem: valorUnitarioRaw,
    valorTotalItem: valorTotalRaw,
    valorOrcamentoExercicio: valorOrcamentoRaw,
    tituloProjetoCompra: null,
    descricaoProjetoCompra: null,
    grupoContratacaoCodigo,
    grupoContratacaoNome,
    unidadeRequisitante: cleanStr(raw.unidadeRequisitante),
    anoPcaProjetoCompra: anoPca,
    dataDesejada: dateOnly(raw.dataDesejada),
    dataInclusaoPncp: str(raw.dataInclusao),
    dataInicioProcessoCompra: null,
    dataFimProcessoCompra: null,
    duracaoProcessoCompra: null,
    numeroItemPncp: numeroItem,
    sequencialPcaPncp,
    numeroControlePncp,
    urlPncp,
    statusContratacaoExecucao: null,
    dataHoraPublicacaoPncp: str(raw.dataPublicacaoPncp) ?? unidade?.dataPublicacaoPncp ?? null,
    dataHoraAtualizacaoItem: str(raw.dataAtualizacao) ?? unidade?.dataAtualizacao ?? null,
  };
}

export function mapPgcDetalheItem(input: unknown): PcaItem | null {
  const raw = asRecord(input);
  const codigoUasg = str(raw.codigoUasg);
  const orgao = str(raw.orgao);
  const numeroArtefato = num(raw.numeroArtefato);
  const anoArtefato = num(raw.anoArtefato);
  const anoPcaProjetoCompra = num(raw.anoPcaProjetoCompra);
  if (!codigoUasg || !orgao || numeroArtefato === null || anoArtefato === null || anoPcaProjetoCompra === null) {
    return null;
  }

  const numeroItemPncp = num(raw.numeroItemPncp);
  const ordemDfd = num(raw.ordemDfd);
  const codigoItemCatalogo = cleanStr(raw.codigoItemCatalogo);
  const tipoRaw = str(raw.tipoItem)?.toUpperCase();
  const tipoItem = tipoRaw === 'M' ? 'M' : tipoRaw === 'S' ? 'S' : null;
  const dedupePart = numeroItemPncp !== null
    ? `pncp-${numeroItemPncp}`
    : `ord-${ordemDfd ?? 'x'}-cat-${codigoItemCatalogo ?? 'x'}-${num(raw.valorTotalItem) ?? '0'}`;

  const codigoClasseMaterial = num(raw.codigoClasseMaterial);
  const nomeClasseMaterial = cleanStr(raw.nomeClasseMaterial);
  const codigoClasseServico = num(raw.codigoClasseServico);
  const nomeClasseServico = cleanStr(raw.nomeClasseServico);
  const classificacaoSuperiorCodigo =
    tipoItem === 'S'
      ? (codigoClasseServico !== null ? String(codigoClasseServico) : null)
      : (codigoClasseMaterial !== null ? String(codigoClasseMaterial) : null);
  const classificacaoSuperiorNome = tipoItem === 'S' ? nomeClasseServico : nomeClasseMaterial;

  return {
    key: `${codigoUasg}-${anoArtefato}-${numeroArtefato}-${dedupePart}`,
    fonte: 'pgc',
    codigoUasg,
    nomeUasg: cleanStr(raw.nomeUasg),
    orgao,
    numeroArtefato,
    anoArtefato,
    descricaoArtefato: cleanStr(raw.descricaoArtefato) ?? `${numeroArtefato}/${anoArtefato}`,
    codigoEstadoArtefato: num(raw.codigoEstadoArtefato),
    codigoCategoriaArtefato: num(raw.codigoCategoriaArtefato),
    ordemDfd,
    descricaoObjetoDfd: cleanStr(raw.descricaoObjetoDfd),
    nivelPrioridadeDfd: num(raw.nivelPrioridadeDfd),
    codigoAreaDfd: cleanStr(raw.codigoAreaDfd),
    dataPrevistaFormalizacaoDemanda: dateOnly(raw.dataPrevistaFormalizacaoDemanda),
    tipoItem,
    categoriaItemPca: tipoItem === 'S' ? 'Serviço' : tipoItem === 'M' ? 'Material' : null,
    itemSustentavel: raw.itemSustentavel === true,
    codigoGrupoMaterial: num(raw.codigoGrupoMaterial),
    nomeGrupoMaterial: cleanStr(raw.nomeGrupoMaterial),
    codigoClasseMaterial,
    nomeClasseMaterial,
    codigoPdmMaterial: num(raw.codigoPdmMaterial),
    nomePdmMaterial: cleanStr(raw.nomePdmMaterial),
    codigoSecaoServico: num(raw.codigoSecaoServico),
    nomeSecaoServico: cleanStr(raw.nomeSecaoServico),
    codigoDivisaoServico: num(raw.codigoDivisaoServico),
    nomeDivisaoServico: cleanStr(raw.nomeDivisaoServico),
    codigoGrupoServico: num(raw.codigoGrupoServico),
    nomeGrupoServico: cleanStr(raw.nomeGrupoServico),
    codigoClasseServico,
    nomeClasseServico,
    codigoSubclasseServico: num(raw.codigoSubclasseServico),
    nomeSubclasseServico: cleanStr(raw.nomeSubclasseServico),
    classificacaoSuperiorCodigo,
    classificacaoSuperiorNome,
    codigoItemCatalogo,
    descricaoItemCatalogo: cleanStr(raw.descricaoItemCatalogo),
    siglaUnidadeFornecimento: cleanStr(raw.siglaUnidadeFornecimento),
    nomeUnidadeFornecimento: cleanStr(raw.nomeUnidadeFornecimento),
    quantidadeItem: num(raw.quantidadeItem),
    valorUnitarioItem: num(raw.valorUnitarioItem),
    valorTotalItem: num(raw.valorTotalItem),
    valorOrcamentoExercicio: null,
    tituloProjetoCompra: cleanStr(raw.tituloProjetoCompra),
    descricaoProjetoCompra: cleanStr(raw.descricaoProjetoCompra),
    grupoContratacaoCodigo: `${codigoUasg}-${numeroArtefato}/${anoArtefato}`,
    grupoContratacaoNome: cleanStr(raw.tituloProjetoCompra) ?? cleanStr(raw.descricaoObjetoDfd),
    unidadeRequisitante: null,
    anoPcaProjetoCompra,
    dataDesejada: null,
    dataInclusaoPncp: null,
    dataInicioProcessoCompra: dateOnly(raw.dataInicioProcessoCompra),
    dataFimProcessoCompra: dateOnly(raw.dataFimProcessoCompra),
    duracaoProcessoCompra: num(raw.duracaoProcessoCompra),
    numeroItemPncp,
    sequencialPcaPncp: null,
    numeroControlePncp: null,
    urlPncp: null,
    statusContratacaoExecucao: num(raw.statusContratacaoExecucao),
    dataHoraPublicacaoPncp: str(raw.dataHoraPublicacaoPncp),
    dataHoraAtualizacaoItem:
      str(raw.dataHoraAtualizacaoItem) ??
      str(raw.dataHoraAtualizacaoDfd) ??
      str(raw.dataHoraAtualizacaoProjetoCompra) ??
      str(raw.dataHoraAtualizacaoArtefato),
  };
}

/**
 * A API /modulo-pgc/1_consultarPgcDetalhe pode retornar o mesmo item de DFD repetido
 * em multiplas linhas (ex.: 6x por revisoes internas). Deduplicamos pela chave logica
 * (UASG + artefato + numeroItemPncp ou ordem/codigo/valor), mantendo o registro mais recente.
 */
export function deduplicatePcaItens(itens: PcaItem[]): PcaItem[] {
  const byLogicalKey = new Map<string, PcaItem>();
  for (const item of itens) {
    const logicalKey = item.numeroItemPncp !== null
      ? [
          item.codigoUasg,
          item.anoPcaProjetoCompra,
          `pncp:${item.numeroItemPncp}`,
        ].join('|')
      : [
          item.codigoUasg,
          item.anoArtefato,
          item.numeroArtefato,
          item.ordemDfd ?? 'x',
          item.codigoItemCatalogo ?? item.descricaoItemCatalogo ?? 'x',
          item.quantidadeItem ?? 'x',
          item.valorTotalItem ?? 'x',
        ].join('|');

    const prev = byLogicalKey.get(logicalKey);
    if (!prev || (item.dataHoraAtualizacaoItem ?? '') > (prev.dataHoraAtualizacaoItem ?? '')) {
      byLogicalKey.set(logicalKey, item);
    }
  }
  return Array.from(byLogicalKey.values());
}

function fallbackMergeKey(item: PcaItem): string {
  return [
    item.codigoUasg,
    item.anoArtefato,
    item.numeroArtefato,
    item.codigoItemCatalogo ?? 'nocat',
    item.valorTotalItem !== null ? Math.round(item.valorTotalItem * 100) : 'noval',
  ].join('|');
}

function maxIsoDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

/**
 * Combina a base completa oficial do PNCP com os dados operacionais extras do PGC
 * (Compras.gov.br). A chave primaria e (codigoUasg + numeroItemPncp); quando o PGC
 * nao traz numeroItemPncp, tenta casar por (UASG + artefato + CATMAT/SER + valor).
 */
export function mergePncpWithPgcItens(
  pncpItens: PcaItem[],
  pgcItensRaw: PcaItem[],
): { itens: PcaItem[]; origens: Omit<PcaOrigensResumo, 'pgcBrutoCount'> } {
  const pgcItens = deduplicatePcaItens(pgcItensRaw);
  const pgcByPncpNum = new Map<string, PcaItem>();
  const pgcByFallback = new Map<string, PcaItem[]>();

  for (const pgc of pgcItens) {
    if (pgc.numeroItemPncp !== null) {
      pgcByPncpNum.set(`${pgc.codigoUasg}|${pgc.numeroItemPncp}`, pgc);
    }
    const fKey = fallbackMergeKey(pgc);
    const bucket = pgcByFallback.get(fKey) ?? [];
    bucket.push(pgc);
    pgcByFallback.set(fKey, bucket);
  }

  const matchedPgcKeys = new Set<string>();
  const merged: PcaItem[] = [];
  let itensEnriquecidosCount = 0;
  let itensSomentePncpCount = 0;

  for (const pncp of pncpItens) {
    let pgcMatch: PcaItem | undefined;
    if (pncp.numeroItemPncp !== null) {
      const byPncp = pgcByPncpNum.get(`${pncp.codigoUasg}|${pncp.numeroItemPncp}`);
      if (byPncp && !matchedPgcKeys.has(byPncp.key)) {
        pgcMatch = byPncp;
      }
    }
    if (!pgcMatch) {
      const candidates = pgcByFallback.get(fallbackMergeKey(pncp)) ?? [];
      pgcMatch = candidates.find((cand) => !matchedPgcKeys.has(cand.key));
    }

    if (!pgcMatch) {
      itensSomentePncpCount += 1;
      merged.push({ ...pncp, fonte: 'pncp' });
      continue;
    }

    matchedPgcKeys.add(pgcMatch.key);
    itensEnriquecidosCount += 1;

    const usePgcQty = (pncp.quantidadeItem === null || pncp.quantidadeItem === 0) && (pgcMatch.quantidadeItem ?? 0) > 0;
    const usePgcUnit = (pncp.valorUnitarioItem === null || pncp.valorUnitarioItem === 0) && (pgcMatch.valorUnitarioItem ?? 0) > 0;

    merged.push({
      ...pncp,
      fonte: 'pncp+pgc',
      nomeUasg: pncp.nomeUasg ?? pgcMatch.nomeUasg,
      numeroArtefato: pncp.numeroArtefato > 0 ? pncp.numeroArtefato : pgcMatch.numeroArtefato,
      anoArtefato: pncp.numeroArtefato > 0 ? pncp.anoArtefato : pgcMatch.anoArtefato,
      descricaoArtefato: pncp.numeroArtefato > 0 ? pncp.descricaoArtefato : pgcMatch.descricaoArtefato,
      codigoEstadoArtefato: pgcMatch.codigoEstadoArtefato,
      codigoCategoriaArtefato: pgcMatch.codigoCategoriaArtefato ?? pncp.codigoCategoriaArtefato,
      ordemDfd: pgcMatch.ordemDfd ?? pncp.ordemDfd,
      descricaoObjetoDfd: pgcMatch.descricaoObjetoDfd ?? pncp.descricaoObjetoDfd,
      nivelPrioridadeDfd: pgcMatch.nivelPrioridadeDfd,
      codigoAreaDfd: pgcMatch.codigoAreaDfd,
      dataPrevistaFormalizacaoDemanda: pgcMatch.dataPrevistaFormalizacaoDemanda,
      tipoItem: pncp.tipoItem ?? pgcMatch.tipoItem,
      categoriaItemPca: pncp.categoriaItemPca ?? pgcMatch.categoriaItemPca,
      itemSustentavel: pgcMatch.itemSustentavel,
      codigoGrupoMaterial: pgcMatch.codigoGrupoMaterial ?? pncp.codigoGrupoMaterial,
      nomeGrupoMaterial: pgcMatch.nomeGrupoMaterial ?? pncp.nomeGrupoMaterial,
      codigoClasseMaterial: pncp.codigoClasseMaterial ?? pgcMatch.codigoClasseMaterial,
      nomeClasseMaterial: pncp.nomeClasseMaterial ?? pgcMatch.nomeClasseMaterial,
      codigoPdmMaterial: pncp.codigoPdmMaterial ?? pgcMatch.codigoPdmMaterial,
      nomePdmMaterial: pncp.nomePdmMaterial ?? pgcMatch.nomePdmMaterial,
      codigoSecaoServico: pgcMatch.codigoSecaoServico,
      nomeSecaoServico: pgcMatch.nomeSecaoServico,
      codigoDivisaoServico: pgcMatch.codigoDivisaoServico,
      nomeDivisaoServico: pgcMatch.nomeDivisaoServico,
      codigoGrupoServico: pgcMatch.codigoGrupoServico,
      nomeGrupoServico: pgcMatch.nomeGrupoServico,
      codigoClasseServico: pncp.codigoClasseServico ?? pgcMatch.codigoClasseServico,
      nomeClasseServico: pncp.nomeClasseServico ?? pgcMatch.nomeClasseServico,
      codigoSubclasseServico: pgcMatch.codigoSubclasseServico,
      nomeSubclasseServico: pgcMatch.nomeSubclasseServico,
      codigoItemCatalogo: pncp.codigoItemCatalogo ?? pgcMatch.codigoItemCatalogo,
      descricaoItemCatalogo: pgcMatch.descricaoItemCatalogo ?? pncp.descricaoItemCatalogo,
      siglaUnidadeFornecimento: pncp.siglaUnidadeFornecimento ?? pgcMatch.siglaUnidadeFornecimento,
      nomeUnidadeFornecimento: pgcMatch.nomeUnidadeFornecimento ?? pncp.nomeUnidadeFornecimento,
      quantidadeItem: usePgcQty ? pgcMatch.quantidadeItem : pncp.quantidadeItem,
      valorUnitarioItem: usePgcUnit ? pgcMatch.valorUnitarioItem : pncp.valorUnitarioItem,
      valorTotalItem: pncp.valorTotalItem ?? pgcMatch.valorTotalItem,
      tituloProjetoCompra: pgcMatch.tituloProjetoCompra,
      descricaoProjetoCompra: pgcMatch.descricaoProjetoCompra,
      dataInicioProcessoCompra: pgcMatch.dataInicioProcessoCompra,
      dataFimProcessoCompra: pgcMatch.dataFimProcessoCompra,
      duracaoProcessoCompra: pgcMatch.duracaoProcessoCompra,
      statusContratacaoExecucao: pgcMatch.statusContratacaoExecucao,
      dataHoraPublicacaoPncp: pncp.dataHoraPublicacaoPncp ?? pgcMatch.dataHoraPublicacaoPncp,
      dataHoraAtualizacaoItem: maxIsoDate(pncp.dataHoraAtualizacaoItem, pgcMatch.dataHoraAtualizacaoItem),
    });
  }

  let itensSomentePgcCount = 0;
  for (const pgc of pgcItens) {
    if (matchedPgcKeys.has(pgc.key)) continue;
    itensSomentePgcCount += 1;
    merged.push({ ...pgc, fonte: 'pgc' });
  }

  return {
    itens: merged,
    origens: {
      pncpItensCount: pncpItens.length,
      pgcDeduplicadoCount: pgcItens.length,
      itensEnriquecidosCount,
      itensSomentePncpCount,
      itensSomentePgcCount,
    },
  };
}

export function agruparPcaPorContratacao(itens: PcaItem[]): PcaContratacao[] {
  const groups = new Map<string, PcaItem[]>();
  for (const item of itens) {
    const groupKey =
      item.numeroArtefato > 0
        ? `${item.codigoUasg}-${item.anoArtefato}-${item.numeroArtefato}`
        : `${item.codigoUasg}-${item.anoPcaProjetoCompra}-sem-grupo-${normalizePcaText(item.categoriaItemPca ?? 'geral') || 'geral'}`;
    const list = groups.get(groupKey) ?? [];
    list.push(item);
    groups.set(groupKey, list);
  }

  const contratacoes: PcaContratacao[] = [];
  for (const [key, groupItens] of groups.entries()) {
    const sorted = groupItens.slice().sort((a, b) => (a.ordemDfd ?? a.numeroItemPncp ?? 99999) - (b.ordemDfd ?? b.numeroItemPncp ?? 99999));
    const first = sorted[0];
    const hasM = sorted.some((i) => i.tipoItem === 'M');
    const hasS = sorted.some((i) => i.tipoItem === 'S');
    const tipoPredominante: PcaContratacao['tipoPredominante'] = hasM && hasS ? 'Misto' : hasS ? 'Serviço' : 'Material';
    const valorTotalEstimado = sorted.reduce((acc, i) => acc + (i.valorTotalItem ?? 0), 0);
    const valorOrcamentoExercicio = sorted.reduce((acc, i) => acc + (i.valorOrcamentoExercicio ?? 0), 0);

    const hasPncp = sorted.some((i) => i.fonte === 'pncp' || i.fonte === 'pncp+pgc');
    const hasPgc = sorted.some((i) => i.fonte === 'pgc' || i.fonte === 'pncp+pgc');
    const fontes: PcaFonteDados = hasPncp && hasPgc ? 'pncp+pgc' : hasPncp ? 'pncp' : 'pgc';

    const codigosCatalogo = Array.from(new Set(sorted.map((i) => i.codigoItemCatalogo).filter((c): c is string => Boolean(c))));
    const pdms = Array.from(
      new Set(
        sorted
          .map((i) => i.nomePdmMaterial ?? i.classificacaoSuperiorNome ?? i.nomeClasseServico ?? i.nomeGrupoServico ?? i.nomeClasseMaterial)
          .filter((c): c is string => Boolean(c)),
      ),
    );
    const categoriasPca = Array.from(
      new Set(
        sorted
          .map((i) => i.categoriaItemPca ?? (i.tipoItem === 'S' ? 'Serviço' : i.tipoItem === 'M' ? 'Material' : null))
          .filter((c): c is string => Boolean(c)),
      ),
    );
    const unidadesRequisitantes = Array.from(
      new Set(sorted.map((i) => i.unidadeRequisitante).filter((c): c is string => Boolean(c))),
    );
    const classificacoesSuperiores = Array.from(
      new Set(sorted.map((i) => i.classificacaoSuperiorNome).filter((c): c is string => Boolean(c))),
    );

    const inicioMin = sorted
      .map((i) => i.dataInicioProcessoCompra)
      .filter((d): d is string => Boolean(d))
      .sort()[0] ?? null;
    const fimMax = sorted
      .map((i) => i.dataFimProcessoCompra)
      .filter((d): d is string => Boolean(d))
      .sort()
      .slice(-1)[0] ?? null;
    const dataDesejadaMin = sorted
      .map((i) => i.dataDesejada)
      .filter((d): d is string => Boolean(d))
      .sort()[0] ?? null;
    const dataFormalizacaoMin = sorted
      .map((i) => i.dataPrevistaFormalizacaoDemanda)
      .filter((d): d is string => Boolean(d))
      .sort()[0] ?? null;
    const dataPublicacaoPncp = sorted
      .map((i) => i.dataHoraPublicacaoPncp)
      .filter((d): d is string => Boolean(d))
      .sort()[0] ?? null;
    const dataUltimaAtualizacao = sorted
      .map((i) => i.dataHoraAtualizacaoItem)
      .filter((d): d is string => Boolean(d))
      .sort()
      .slice(-1)[0] ?? null;

    const firstWithPgc = sorted.find((i) => i.fonte === 'pncp+pgc' || i.fonte === 'pgc');
    const firstWithPncp = sorted.find((i) => i.urlPncp || i.grupoContratacaoNome);

    const grupoContratacaoCodigo = firstWithPncp?.grupoContratacaoCodigo ?? first.grupoContratacaoCodigo;
    const grupoContratacaoNome = firstWithPncp?.grupoContratacaoNome ?? first.grupoContratacaoNome;
    const tituloProjetoCompra = firstWithPgc?.tituloProjetoCompra ?? first.tituloProjetoCompra;
    const descricaoProjetoCompra = firstWithPgc?.descricaoProjetoCompra ?? first.descricaoProjetoCompra;
    const descricaoObjetoDfd =
      firstWithPgc?.descricaoObjetoDfd ??
      grupoContratacaoNome ??
      first.descricaoObjetoDfd;

    const prioridadeMax = sorted.reduce<number | null>((acc, i) => {
      if (i.nivelPrioridadeDfd === null) return acc;
      return acc === null ? i.nivelPrioridadeDfd : Math.max(acc, i.nivelPrioridadeDfd);
    }, null);

    contratacoes.push({
      key,
      fontes,
      codigoUasg: first.codigoUasg,
      nomeUasg: first.nomeUasg,
      anoPca: first.anoPcaProjetoCompra,
      numeroArtefato: first.numeroArtefato,
      anoArtefato: first.anoArtefato,
      descricaoArtefato: first.descricaoArtefato,
      grupoContratacaoCodigo,
      grupoContratacaoNome,
      tituloProjetoCompra,
      descricaoProjetoCompra,
      descricaoObjetoDfd,
      codigoAreaDfd: firstWithPgc?.codigoAreaDfd ?? first.codigoAreaDfd,
      nivelPrioridadeDfd: prioridadeMax,
      tipoPredominante,
      categoriasPca,
      unidadesRequisitantes,
      classificacoesSuperiores,
      itensCount: sorted.length,
      itensSustentaveisCount: sorted.filter((i) => i.itemSustentavel).length,
      valorTotalEstimado: Math.round(valorTotalEstimado * 100) / 100,
      valorOrcamentoExercicio: Math.round(valorOrcamentoExercicio * 100) / 100,
      dataPrevistaFormalizacao: dataFormalizacaoMin,
      dataDesejada: dataDesejadaMin,
      dataInicioProcessoCompra: inicioMin,
      dataFimProcessoCompra: fimMax,
      duracaoDias: firstWithPgc?.duracaoProcessoCompra ?? first.duracaoProcessoCompra,
      statusContratacaoExecucao: firstWithPgc?.statusContratacaoExecucao ?? first.statusContratacaoExecucao,
      dataPublicacaoPncp,
      dataUltimaAtualizacao,
      numeroControlePncp: firstWithPncp?.numeroControlePncp ?? first.numeroControlePncp,
      urlPncp: firstWithPncp?.urlPncp ?? first.urlPncp,
      codigosCatalogo,
      pdms,
      itens: sorted,
    });
  }

  return contratacoes.sort((a, b) => {
    const dateA = a.dataInicioProcessoCompra ?? a.dataPrevistaFormalizacao ?? a.dataDesejada ?? '9999-12-31';
    const dateB = b.dataInicioProcessoCompra ?? b.dataPrevistaFormalizacao ?? b.dataDesejada ?? '9999-12-31';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return b.valorTotalEstimado - a.valorTotalEstimado;
  });
}

export function buildOportunidadesConjuntas(itens: PcaItem[]): PcaOportunidadeConjunta[] {
  const byPdm = new Map<string, {
    tipoItem: 'Material' | 'Serviço';
    codigo: string;
    nome: string;
    byCampus: Map<string, { nomeUasg: string | null; valorTotal: number; quantidadeTotal: number; artefatos: Set<string> }>;
  }>();

  for (const item of itens) {
    const isMaterial = item.tipoItem !== 'S';
    const codigo = isMaterial
      ? (item.codigoPdmMaterial
          ? `PDM-${item.codigoPdmMaterial}`
          : item.codigoClasseMaterial
            ? `CL-${item.codigoClasseMaterial}`
            : item.classificacaoSuperiorCodigo
              ? `CL-${item.classificacaoSuperiorCodigo}`
              : null)
      : (item.codigoItemCatalogo
          ? `CATSER-${item.codigoItemCatalogo}`
          : item.codigoClasseServico
            ? `SRV-${item.codigoClasseServico}`
            : item.classificacaoSuperiorCodigo
              ? `SRV-${item.classificacaoSuperiorCodigo}`
              : null);
    const nome = isMaterial
      ? (item.nomePdmMaterial ?? item.nomeClasseMaterial ?? item.classificacaoSuperiorNome ?? item.descricaoItemCatalogo)
      : (item.descricaoItemCatalogo ?? item.nomeClasseServico ?? item.classificacaoSuperiorNome ?? item.nomeGrupoServico);

    if (!codigo || !nome) continue;
    const key = `${isMaterial ? 'M' : 'S'}:${codigo}`;
    const entry = byPdm.get(key) ?? {
      tipoItem: isMaterial ? 'Material' : 'Serviço',
      codigo,
      nome,
      byCampus: new Map(),
    };
    const campusEntry = entry.byCampus.get(item.codigoUasg) ?? {
      nomeUasg: item.nomeUasg,
      valorTotal: 0,
      quantidadeTotal: 0,
      artefatos: new Set<string>(),
    };
    campusEntry.valorTotal += item.valorTotalItem ?? 0;
    campusEntry.quantidadeTotal += item.quantidadeItem ?? 0;
    campusEntry.artefatos.add(item.descricaoArtefato);
    entry.byCampus.set(item.codigoUasg, campusEntry);
    byPdm.set(key, entry);
  }

  const oportunidades: PcaOportunidadeConjunta[] = [];
  for (const [key, entry] of byPdm.entries()) {
    if (entry.byCampus.size < 2) continue;
    const campi = Array.from(entry.byCampus.entries())
      .map(([codigoUasg, info]) => ({
        codigoUasg,
        nomeUasg: info.nomeUasg,
        valorTotal: Math.round(info.valorTotal * 100) / 100,
        quantidadeTotal: Math.round(info.quantidadeTotal * 100) / 100,
        artefatos: Array.from(info.artefatos),
      }))
      .sort((a, b) => b.valorTotal - a.valorTotal);

    oportunidades.push({
      key,
      tipoItem: entry.tipoItem,
      codigoGrupoOuPdm: entry.codigo,
      nomeGrupoOuPdm: entry.nome,
      campi,
      totalCampi: campi.length,
      valorTotalCombinado: Math.round(campi.reduce((acc, c) => acc + c.valorTotal, 0) * 100) / 100,
      quantidadeTotalCombinada: Math.round(campi.reduce((acc, c) => acc + c.quantidadeTotal, 0) * 100) / 100,
    });
  }

  return oportunidades.sort((a, b) => b.totalCampi - a.totalCampi || b.valorTotalCombinado - a.valorTotalCombinado);
}

export function buildCampiResumoRede(contratacoes: PcaContratacao[]): PcaCampusResumoRede[] {
  const byCampus = new Map<string, PcaCampusResumoRede>();
  for (const c of contratacoes) {
    const current = byCampus.get(c.codigoUasg) ?? {
      codigoUasg: c.codigoUasg,
      nomeUasg: c.nomeUasg,
      contratacoesCount: 0,
      itensCount: 0,
      valorTotalEstimado: 0,
      valorOrcamentoExercicio: 0,
      numeroControlePncp: c.numeroControlePncp,
      urlPncp: c.urlPncp,
    };
    current.contratacoesCount += 1;
    current.itensCount += c.itensCount;
    current.valorTotalEstimado = Math.round((current.valorTotalEstimado + c.valorTotalEstimado) * 100) / 100;
    current.valorOrcamentoExercicio = Math.round((current.valorOrcamentoExercicio + c.valorOrcamentoExercicio) * 100) / 100;
    if (!current.urlPncp && c.urlPncp) current.urlPncp = c.urlPncp;
    if (!current.numeroControlePncp && c.numeroControlePncp) current.numeroControlePncp = c.numeroControlePncp;
    byCampus.set(c.codigoUasg, current);
  }
  return Array.from(byCampus.values()).sort((a, b) => b.valorTotalEstimado - a.valorTotalEstimado);
}

function diasAteData(isoDate: string | null | undefined, today = new Date()): number | null {
  if (!isoDate) return null;
  const target = Date.parse(`${isoDate.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(target)) return null;
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((target - start) / 86_400_000);
}

/**
 * Cruzamento estritamente deterministico entre PCA e registros ja carregados no SIAGES:
 * 1. IRP: chave oficial exata `irp.contratacao === contratacao.grupoContratacaoCodigo` (`vinculoOficial = true`)
 * 2. Pregao PNCP: codigo(s) CATMAT/CATSER exato(s) em comum no mesmo campus/ano
 * 3. Ata ARP: gerada por um pregao vinculado (`numeroCompra/anoCompra` exato) OU CATMAT/CATSER exato em comum
 *    (quando a Ata casa por CATMAT/CATSER e sua licitacao de origem esta na lista de pregoes, vincula tambem o pregao)
 * 4. Contrato: `licitacaoNumero` (`numero/ano` exato) igual ao de um pregao ou ata vinculados,
 *    respeitando tambem a modalidade quando informada em ambos os lados (ex.: Pregao nao casa com Dispensa)
 *
 * Regra de confiabilidade do estagio:
 * - So avanca para `irp`/`pregao-*`/`ata`/`contrato` quando ha vinculo oficial da contratacao
 *   OU quando 100% dos itens da contratacao do PCA estao cobertos por CATMAT/CATSER exato.
 * - Quando apenas parte dos itens bate por CATMAT/CATSER (sem chave oficial), classifica como
 *   `atendimento-parcial` e contabiliza apenas os itens/valores efetivamente atendidos.
 */
export function cruzarPcaComBaseSiages(input: {
  contratacoes: PcaContratacao[];
  irps: Array<{
    key: string;
    numeroIrp: string;
    contratacao?: string | null;
    situacao: string | null;
    titulo: string | null;
  }>;
  pregoes: Array<{
    numeroControlePncp: string;
    numeroCompra: string | null;
    anoCompra: number;
    modalidade?: string | null;
    objeto: string | null;
    valorEstimado: number | null;
    valorHomologado: number | null;
    srp: boolean | null;
    codigosItens?: string[];
  }>;
  atas: Array<{
    ataKey: string;
    numeroAta: string;
    numeroCompra: string | null;
    anoCompra: number | null;
    objeto: string | null;
    vigenciaFinal: string | null;
    codigosItens?: string[];
  }>;
  contratos: Array<{
    id: string;
    numero: string;
    fornecedorNome: string | null;
    objeto: string | null;
    valorGlobal: number | null;
    vigenciaFim: string | null;
    licitacaoNumero?: string | null;
    modalidade?: string | null;
  }>;
  today?: Date;
}): PcaContratacaoCruzada[] {
  const today = input.today ?? new Date();

  const pregaoByCompraKey = new Map<string, (typeof input.pregoes)[number]>();
  for (const pregao of input.pregoes) {
    const compraKey = normalizeLicitacaoNumeroAno(pregao.numeroCompra, pregao.anoCompra);
    if (compraKey && !pregaoByCompraKey.has(compraKey)) {
      pregaoByCompraKey.set(compraKey, pregao);
    }
  }

  return input.contratacoes.map((contratacao) => {
    const pcaCatalogoSet = new Set(
      contratacao.codigosCatalogo
        .map((c) => normalizeCatalogoCode(c))
        .filter((c): c is string => Boolean(c)),
    );
    const contratacaoKey = normalizeContratacaoKey(
      contratacao.grupoContratacaoCodigo ??
        (contratacao.numeroArtefato > 0
          ? `${contratacao.codigoUasg}-${contratacao.numeroArtefato}/${contratacao.anoArtefato}`
          : null),
    );

    // 1. IRPs: somente chave oficial exata de contratacao (ex.: "158366-29/2026")
    const irps: PcaMatchIrp[] = [];
    if (contratacaoKey) {
      for (const irp of input.irps) {
        const irpContratacaoKey = normalizeContratacaoKey(irp.contratacao);
        if (irpContratacaoKey && irpContratacaoKey === contratacaoKey) {
          irps.push({
            key: irp.key,
            numeroIrp: irp.numeroIrp,
            contratacao: irp.contratacao ?? null,
            situacao: irp.situacao,
            titulo: irp.titulo,
            motivo: `Chave oficial da contratação (${irpContratacaoKey})`,
          });
        }
      }
    }
    const vinculoOficial = irps.length > 0;

    // 2. Pregoes PNCP: somente codigos CATMAT/CATSER exatos em comum no mesmo campus e ano
    const pregoes: PcaMatchPregao[] = [];
    const matchedPregaoPncpIds = new Set<string>();
    const matchedCompraModalidades = new Map<string, PcaModalidadeGrupo | null>();
    const codigosAtendidosSet = new Set<string>();

    for (const pregao of input.pregoes) {
      const codigosEmComum = Array.from(
        new Set(
          (pregao.codigosItens ?? [])
            .map((c) => normalizeCatalogoCode(c))
            .filter((c): c is string => Boolean(c) && pcaCatalogoSet.has(c)),
        ),
      );
      if (codigosEmComum.length > 0) {
        for (const c of codigosEmComum) codigosAtendidosSet.add(c);
        const compraKey = normalizeLicitacaoNumeroAno(pregao.numeroCompra, pregao.anoCompra);
        if (compraKey) {
          matchedCompraModalidades.set(compraKey, normalizeModalidadeGrupo(pregao.modalidade));
        }
        matchedPregaoPncpIds.add(pregao.numeroControlePncp);
        pregoes.push({
          numeroControlePncp: pregao.numeroControlePncp,
          numeroCompra: pregao.numeroCompra,
          anoCompra: pregao.anoCompra,
          objeto: pregao.objeto,
          valorEstimado: pregao.valorEstimado,
          valorHomologado: pregao.valorHomologado,
          srp: pregao.srp,
          codigosEmComum,
          motivo: `${codigosEmComum.length} código(s) CATMAT/CATSER exato(s) em comum`,
        });
      }
    }

    // 3. Atas vigentes: gerada pelo pregao vinculado (numero/ano exato) OU CATMAT/CATSER exato em comum
    const atas: PcaMatchAta[] = [];
    for (const ata of input.atas) {
      const ataCompraKey = normalizeLicitacaoNumeroAno(ata.numeroCompra, ata.anoCompra);
      const fromPregao = Boolean(ataCompraKey && matchedCompraModalidades.has(ataCompraKey));
      const codigosEmComum = Array.from(
        new Set(
          (ata.codigosItens ?? [])
            .map((c) => normalizeCatalogoCode(c))
            .filter((c): c is string => Boolean(c) && pcaCatalogoSet.has(c)),
        ),
      );

      if (fromPregao || codigosEmComum.length > 0) {
        for (const c of codigosEmComum) codigosAtendidosSet.add(c);
        if (ataCompraKey) {
          const pregaoOrigem = pregaoByCompraKey.get(ataCompraKey);
          if (!matchedCompraModalidades.has(ataCompraKey)) {
            matchedCompraModalidades.set(
              ataCompraKey,
              pregaoOrigem ? normalizeModalidadeGrupo(pregaoOrigem.modalidade) : 'pregao',
            );
          }
          // Back-link deterministico: se a Ata casou por CATMAT/CATSER, vincula o pregao de origem exato
          if (pregaoOrigem && !matchedPregaoPncpIds.has(pregaoOrigem.numeroControlePncp)) {
            matchedPregaoPncpIds.add(pregaoOrigem.numeroControlePncp);
            pregoes.push({
              numeroControlePncp: pregaoOrigem.numeroControlePncp,
              numeroCompra: pregaoOrigem.numeroCompra,
              anoCompra: pregaoOrigem.anoCompra,
              objeto: pregaoOrigem.objeto,
              valorEstimado: pregaoOrigem.valorEstimado,
              valorHomologado: pregaoOrigem.valorHomologado,
              srp: pregaoOrigem.srp,
              codigosEmComum,
              motivo: `Licitação de origem da Ata ${ata.numeroAta} (${ataCompraKey})`,
            });
          }
        }

        atas.push({
          ataKey: ata.ataKey,
          numeroAta: ata.numeroAta,
          numeroCompra: ata.numeroCompra,
          anoCompra: ata.anoCompra,
          objeto: ata.objeto,
          vigenciaFinal: ata.vigenciaFinal,
          codigosEmComum,
          motivo: fromPregao && codigosEmComum.length > 0
            ? `Gerada pelo pregão vinculado + ${codigosEmComum.length} CATMAT/CATSER em comum`
            : fromPregao
              ? `Gerada pelo pregão vinculado (${ataCompraKey})`
              : `${codigosEmComum.length} código(s) CATMAT/CATSER exato(s) em comum`,
        });
      }
    }

    // 4. Contratos ativos: numero/ano de licitacao exato + validacao de modalidade quando disponivel
    const contratos: PcaMatchContrato[] = [];
    if (matchedCompraModalidades.size > 0) {
      for (const contrato of input.contratos) {
        const licKey = normalizeLicitacaoNumeroAno(contrato.licitacaoNumero);
        if (!licKey || !matchedCompraModalidades.has(licKey)) continue;

        const expectedMod = matchedCompraModalidades.get(licKey);
        const contratoMod = normalizeModalidadeGrupo(contrato.modalidade);
        if (expectedMod && contratoMod && expectedMod !== contratoMod) {
          continue;
        }

        contratos.push({
          id: contrato.id,
          numero: contrato.numero,
          fornecedorNome: contrato.fornecedorNome,
          objeto: contrato.objeto,
          valorGlobal: contrato.valorGlobal,
          vigenciaFim: contrato.vigenciaFim,
          licitacaoNumero: contrato.licitacaoNumero ?? null,
          motivo: contratoMod
            ? `Licitação de origem exata (${licKey} · ${contrato.modalidade})`
            : `Licitação de origem exata (${licKey})`,
        });
      }
    }

    // Cobertura real por item (evita mascarar 2/14 itens como grupo inteiro atendido)
    const itensAtendidosPorCatmat = contratacao.itens.filter((item) => {
      const code = normalizeCatalogoCode(item.codigoItemCatalogo);
      return Boolean(code && codigosAtendidosSet.has(code));
    });
    const itensAtendidosKeys = vinculoOficial
      ? contratacao.itens.map((i) => i.key)
      : itensAtendidosPorCatmat.map((i) => i.key);
    const itensAtendidosCount = itensAtendidosKeys.length;
    const valorItensAtendidos = vinculoOficial
      ? contratacao.valorTotalEstimado
      : Math.round(itensAtendidosPorCatmat.reduce((acc, i) => acc + (i.valorTotalItem ?? 0), 0) * 100) / 100;
    const coberturaIntegral = vinculoOficial || (contratacao.itensCount > 0 && itensAtendidosCount >= contratacao.itensCount);

    const diasParaInicio = diasAteData(
      contratacao.dataInicioProcessoCompra ?? contratacao.dataPrevistaFormalizacao ?? contratacao.dataDesejada,
      today,
    );
    const diasParaFim = diasAteData(contratacao.dataFimProcessoCompra ?? contratacao.dataDesejada, today);

    // Estagio consolidado no ciclo de compras
    let estagio: PcaEstagioCiclo = 'planejado';
    if (coberturaIntegral) {
      if (contratos.length > 0) {
        estagio = 'contrato';
      } else if (atas.length > 0) {
        estagio = 'ata';
      } else if (pregoes.some((p) => (p.valorHomologado ?? 0) > 0)) {
        estagio = 'pregao-homologado';
      } else if (pregoes.length > 0) {
        estagio = 'pregao-andamento';
      } else if (irps.length > 0) {
        estagio = 'irp';
      }
    } else if (itensAtendidosCount > 0) {
      estagio = 'atendimento-parcial';
    } else if (diasParaInicio !== null && diasParaInicio < 0) {
      estagio = 'atrasado';
    }

    return {
      ...contratacao,
      estagio,
      vinculoOficial,
      itensAtendidosCount,
      itensAtendidosKeys,
      valorItensAtendidos,
      diasParaInicio,
      diasParaFim,
      irps,
      pregoes,
      atas,
      contratos,
    };
  });
}

export const PCA_ESTAGIO_META: Record<PcaEstagioCiclo, { label: string; tone: 'emerald' | 'blue' | 'amber' | 'destructive' | 'muted' }> = {
  contrato: { label: 'Contrato ativo', tone: 'emerald' },
  ata: { label: 'Ata vigente', tone: 'emerald' },
  'pregao-homologado': { label: 'Pregão homologado', tone: 'blue' },
  'pregao-andamento': { label: 'Em pregão', tone: 'blue' },
  irp: { label: 'Em IRP', tone: 'amber' },
  'atendimento-parcial': { label: 'Atendimento parcial', tone: 'amber' },
  atrasado: { label: 'Atrasado s/ licitação', tone: 'destructive' },
  planejado: { label: 'Planejado (no prazo)', tone: 'muted' },
};

export const PCA_PRIORIDADE_LABEL: Record<number, string> = {
  0: 'Baixa',
  1: 'Média',
  2: 'Alta',
};
