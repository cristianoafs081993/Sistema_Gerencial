export type ContratacaoRaw = Record<string, unknown>;

export type EnquadramentoArt75 = 'inciso-i' | 'inciso-ii' | 'outro-amparo' | 'nao-aplicavel';

export type LimiteArt75Ano = {
  ano: number;
  normativo: string;
  incisoI: number;
  incisoII: number;
  manutencaoVeiculosParagrafo7: number;
};

export const LIMITES_ART75_POR_ANO: Record<number, LimiteArt75Ano> = {
  2024: {
    ano: 2024,
    normativo: 'Decreto nº 11.871/2023',
    incisoI: 119_812.02,
    incisoII: 59_906.02,
    manutencaoVeiculosParagrafo7: 9_584.97,
  },
  2025: {
    ano: 2025,
    normativo: 'Decreto nº 12.343/2024',
    incisoI: 125_451.15,
    incisoII: 62_725.59,
    manutencaoVeiculosParagrafo7: 10_036.10,
  },
  2026: {
    ano: 2026,
    normativo: 'Decreto nº 12.807/2025',
    incisoI: 130_984.20,
    incisoII: 65_492.11,
    manutencaoVeiculosParagrafo7: 10_478.74,
  },
  2027: {
    ano: 2027,
    normativo: 'Portaria MGI nº 10.379/2026',
    incisoI: 137_634.36,
    incisoII: 68_817.19,
    manutencaoVeiculosParagrafo7: 11_010.75,
  },
};

export function getLimitesArt75(ano: number): LimiteArt75Ano {
  if (LIMITES_ART75_POR_ANO[ano]) return LIMITES_ART75_POR_ANO[ano];
  const years = Object.keys(LIMITES_ART75_POR_ANO).map(Number).sort((a, b) => a - b);
  if (ano < years[0]) return LIMITES_ART75_POR_ANO[years[0]];
  return LIMITES_ART75_POR_ANO[years[years.length - 1]];
}

export type Modalidade14133Option = {
  codigo: number;
  nome: string;
  sigla: string;
  direta?: boolean;
};

export const MODALIDADES_14133: Modalidade14133Option[] = [
  { codigo: 8, nome: 'Dispensa de Licitação', sigla: 'Dispensa', direta: true },
  { codigo: 9, nome: 'Inexigibilidade', sigla: 'Inexigibilidade', direta: true },
  { codigo: 4, nome: 'Concorrência - Eletrônica', sigla: 'Concorrência' },
  { codigo: 6, nome: 'Pregão - Eletrônico', sigla: 'Pregão' },
  { codigo: 12, nome: 'Credenciamento', sigla: 'Credenciamento' },
  { codigo: 5, nome: 'Concorrência - Presencial', sigla: 'Concorrência Pres.' },
  { codigo: 7, nome: 'Pregão - Presencial', sigla: 'Pregão Pres.' },
  { codigo: 1, nome: 'Leilão - Eletrônico', sigla: 'Leilão' },
  { codigo: 2, nome: 'Diálogo Competitivo', sigla: 'Diálogo' },
  { codigo: 3, nome: 'Concurso', sigla: 'Concurso' },
];

export const MODALIDADE_DISPENSA = 8;
export const MODALIDADE_INEXIGIBILIDADE = 9;

export function getModalidade14133Nome(codigo: number | null | undefined, fallback?: string | null): string {
  if (fallback && fallback.trim()) return fallback.trim();
  const found = MODALIDADES_14133.find((m) => m.codigo === codigo);
  return found ? found.nome : codigo ? `Modalidade ${codigo}` : 'Não informada';
}

export type Contratacao14133 = {
  key: string;
  idCompra: string | null;
  numeroControlePncp: string | null;
  anoCompra: number | null;
  sequencialCompra: number | null;
  numeroCompra: string | null;
  processo: string | null;
  objetoCompra: string | null;
  modalidadeId: number | null;
  modalidadeNome: string;
  modoDisputaNome: string | null;
  situacaoCompraNome: string | null;
  amparoLegalCodigo: number | null;
  amparoLegalNome: string | null;
  amparoLegalDescricao: string | null;
  enquadramentoArt75: EnquadramentoArt75;
  orgaoCnpj: string | null;
  orgaoRazaoSocial: string | null;
  uasgCodigo: string | null;
  uasgNome: string | null;
  ufSigla: string | null;
  municipioNome: string | null;
  valorTotalEstimado: number | null;
  valorTotalHomologado: number | null;
  srp: boolean;
  contratacaoExcluida: boolean;
  dataPublicacaoPncp: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
  dataAtualizacaoPncp: string | null;
  linkSistemaOrigem: string | null;
};

export type ItemContratacao14133 = {
  key: string;
  idCompra: string | null;
  idCompraItem: string | null;
  numeroControlePncp: string | null;
  numeroItem: number | null;
  codItemCatalogo: string | null;
  descricaoResumida: string | null;
  materialOuServico: 'M' | 'S' | null;
  materialOuServicoNome: string | null;
  codigoGrupo: string | null;
  nomeGrupo: string | null;
  codigoClasse: string | null;
  nomeClasse: string | null;
  codigoPdm: string | null;
  nomePdm: string | null;
  codigoNcm: string | null;
  unidadeMedida: string | null;
  quantidade: number | null;
  valorUnitarioEstimado: number | null;
  valorTotalEstimado: number | null;
  valorUnitarioResultado: number | null;
  valorTotalResultado: number | null;
  situacaoItemNome: string | null;
  temResultado: boolean;
  tipoBeneficioNome: string | null;
  uasgCodigo: string | null;
  orgaoCnpj: string | null;
  dataInclusaoPncp: string | null;
};

export type ResultadoContratacao14133 = {
  key: string;
  idCompra: string | null;
  idCompraItem: string | null;
  numeroControlePncp: string | null;
  numeroItem: number | null;
  descricaoItem: string | null;
  codItemCatalogo: string | null;
  niFornecedor: string | null;
  nomeFornecedor: string | null;
  porteFornecedorNome: string | null;
  situacaoResultadoNome: string | null;
  quantidadeHomologada: number | null;
  valorUnitarioHomologado: number | null;
  valorTotalHomologado: number | null;
  aplicacaoBeneficioMeepp: boolean;
  aplicacaoMargemPreferencia: boolean;
  aplicacaoCriterioDesempate: boolean;
  dataResultado: string | null;
  uasgCodigo: string | null;
  uasgNome: string | null;
  orgaoCnpj: string | null;
  orgaoRazaoSocial: string | null;
  ufSigla: string | null;
};

export type NivelAlertaFracionamento = 'critico' | 'atencao' | 'ok';

export type OcorrenciaFracionamento = {
  contratacaoKey: string;
  numeroCompra: string | null;
  anoCompra: number | null;
  processo: string | null;
  objetoCompra: string | null;
  dataPublicacaoPncp: string | null;
  amparoLegalNome: string | null;
  numeroItem: number | null;
  codItemCatalogo: string | null;
  descricaoItem: string | null;
  valorConsiderado: number;
  origemValor: 'homologado' | 'estimado';
  fornecedorNome: string | null;
  fornecedorNi: string | null;
};

export type GrupoFracionamentoArt75 = {
  key: string;
  enquadramento: 'inciso-i' | 'inciso-ii';
  tipoClassificacao: 'PDM' | 'Classe' | 'Grupo' | 'Item' | 'Sem Classificação';
  codigoClassificacao: string | null;
  nomeClassificacao: string;
  materialOuServico: 'M' | 'S' | null;
  valorTotal: number;
  valorHomologado: number;
  valorEstimadoSemResultado: number;
  tetoLegal: number;
  percentualTeto: number;
  saldoRestante: number;
  nivelAlerta: NivelAlertaFracionamento;
  contratacoesCount: number;
  itensCount: number;
  ocorrencias: OcorrenciaFracionamento[];
};

export type ResumoFracionamentoArt75 = {
  ano: number;
  limites: LimiteArt75Ano;
  dispensasAnalisadas: number;
  dispensasIncisoI: number;
  dispensasIncisoII: number;
  dispensasOutrosAmparos: number;
  dispensasSemItensDetalhados: number;
  totalIncisoI: number;
  totalIncisoII: number;
  gruposCriticos: number;
  gruposAtencao: number;
  grupos: GrupoFracionamentoArt75[];
};

export type DossieFornecedorResumo = {
  niFornecedor: string;
  nomeFornecedor: string | null;
  porteFornecedorNome: string | null;
  totalHomologado: number;
  itensVencidosCount: number;
  comprasDistintasCount: number;
  orgaosDistintosCount: number;
  itensComBeneficioMeepp: number;
  porOrgao: Array<{
    orgaoCnpj: string;
    orgaoNome: string;
    uasgs: string[];
    itensCount: number;
    valorTotal: number;
  }>;
  resultados: ResultadoContratacao14133[];
};

function firstNonEmptyString(raw: ContratacaoRaw, keys: string[]): string | null {
  for (const key of keys) {
    const val = raw[key];
    if (val === null || val === undefined) continue;
    const str = String(val).trim();
    if (str) return str;
  }
  return null;
}

function firstNumber(raw: ContratacaoRaw, keys: string[]): number | null {
  for (const key of keys) {
    const val = raw[key];
    if (val === null || val === undefined || val === '') continue;
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function firstBoolean(raw: ContratacaoRaw, keys: string[]): boolean {
  for (const key of keys) {
    const val = raw[key];
    if (typeof val === 'boolean') return val;
    if (val === 1 || val === '1' || String(val).toLowerCase() === 'true' || String(val).toLowerCase() === 's') {
      return true;
    }
    if (val === 0 || val === '0' || String(val).toLowerCase() === 'false' || String(val).toLowerCase() === 'n') {
      return false;
    }
  }
  return false;
}

export function normalizeSearchText(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDocumentNumber(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function formatCnpjCpf(value: string | null | undefined): string {
  const digits = normalizeDocumentNumber(value);
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return value ? String(value) : '-';
}

export function splitIsoDateWindows(
  dataInicial: string,
  dataFinal: string,
  maxDays = 180,
): Array<{ dataInicial: string; dataFinal: string }> {
  const start = new Date(`${dataInicial.slice(0, 10)}T00:00:00.000Z`);
  const end = new Date(`${dataFinal.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }
  const windows: Array<{ dataInicial: string; dataFinal: string }> = [];
  let cursor = start;
  while (cursor <= end) {
    const next = new Date(cursor);
    next.setUTCDate(next.getUTCDate() + Math.max(1, maxDays) - 1);
    const resolvedEnd = next < end ? next : end;
    windows.push({
      dataInicial: cursor.toISOString().slice(0, 10),
      dataFinal: resolvedEnd.toISOString().slice(0, 10),
    });
    const after = new Date(resolvedEnd);
    after.setUTCDate(after.getUTCDate() + 1);
    cursor = after;
  }
  return windows;
}

export function classificarEnquadramentoArt75(input: {
  modalidadeId: number | null;
  amparoLegalCodigo: number | null;
  amparoLegalNome: string | null;
  amparoLegalDescricao: string | null;
}): EnquadramentoArt75 {
  if (input.modalidadeId !== MODALIDADE_DISPENSA) {
    return 'nao-aplicavel';
  }
  if (input.amparoLegalCodigo === 18) return 'inciso-i';
  if (input.amparoLegalCodigo === 19) return 'inciso-ii';

  const text = normalizeSearchText(`${input.amparoLegalNome ?? ''} ${input.amparoLegalDescricao ?? ''}`);
  if (!text) return 'outro-amparo';

  const mencionaArt75 = /\b75\b/.test(text);
  if (mencionaArt75) {
    // Ordem importa: checar II antes de I para não confundir "ii" com "i"
    if (/(?:inciso\s+ii\b|75\s*,?\s*ii\b|outros servicos e compras)/.test(text) && !/\biii\b/.test(text)) {
      return 'inciso-ii';
    }
    if (/(?:inciso\s+i\b|75\s*,?\s*i\b|obras e servicos de engenharia|manutencao de veiculos)/.test(text) && !/\bii\b|\biii\b|\biv\b|\bix\b/.test(text)) {
      return 'inciso-i';
    }
  }
  return 'outro-amparo';
}

function asRecord(value: unknown): ContratacaoRaw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as ContratacaoRaw) : {};
}

export function mapContratacao14133(raw: ContratacaoRaw): Contratacao14133 {
  const unidade = asRecord(raw.unidadeOrgao);
  const orgao = asRecord(raw.orgaoEntidade);
  const amparo = asRecord(raw.amparoLegal);

  const idCompra = firstNonEmptyString(raw, ['idCompra', 'id_compra']);
  const numeroControlePncp = firstNonEmptyString(raw, ['numeroControlePNCP', 'numeroControlePncp', 'idContratacaoPncp']);
  const modalidadeId = firstNumber(raw, ['codigoModalidade', 'modalidadeId', 'codigoModalidadeCompra']);
  const modalidadeNome = getModalidade14133Nome(
    modalidadeId,
    firstNonEmptyString(raw, ['modalidadeNome', 'nomeModalidade']),
  );
  const amparoLegalCodigo =
    firstNumber(raw, ['amparoLegalCodigoPncp', 'amparoLegalCodigo', 'codigoAmparoLegal']) ??
    firstNumber(amparo, ['codigo']);
  const amparoLegalNome =
    firstNonEmptyString(raw, ['amparoLegalNomePncp', 'amparoLegalNome', 'nomeAmparoLegal']) ??
    firstNonEmptyString(amparo, ['nome']);
  const amparoLegalDescricao =
    firstNonEmptyString(raw, ['amparoLegalDescricaoPncp', 'amparoLegalDescricao', 'descricaoAmparoLegal']) ??
    firstNonEmptyString(amparo, ['descricao']);
  const anoCompra = firstNumber(raw, ['anoCompraPncp', 'anoCompra', 'anoContratacao']);
  const sequencialCompra = firstNumber(raw, ['sequencialCompraPncp', 'sequencialCompra', 'sequencialContratacao']);
  const numeroCompra = firstNonEmptyString(raw, ['numeroCompra', 'numeroCompraPncp']);
  const uasgCodigo =
    firstNonEmptyString(raw, ['unidadeOrgaoCodigoUnidade', 'codigoUnidade', 'codigoUasg', 'uasg']) ??
    firstNonEmptyString(unidade, ['codigoUnidade']);

  const key = numeroControlePncp ?? idCompra ?? `${uasgCodigo ?? 'uasg'}-${modalidadeId ?? 0}-${numeroCompra ?? sequencialCompra ?? '0'}/${anoCompra ?? 0}`;

  return {
    key,
    idCompra,
    numeroControlePncp,
    anoCompra,
    sequencialCompra,
    numeroCompra,
    processo: firstNonEmptyString(raw, ['processo', 'numeroProcesso']),
    objetoCompra: firstNonEmptyString(raw, ['objetoCompra', 'objetoCompraPncp', 'objeto']),
    modalidadeId,
    modalidadeNome,
    modoDisputaNome: firstNonEmptyString(raw, ['modoDisputaNomePncp', 'modoDisputaNome']),
    situacaoCompraNome: firstNonEmptyString(raw, ['situacaoCompraNomePncp', 'situacaoCompraNome', 'situacao']),
    amparoLegalCodigo,
    amparoLegalNome,
    amparoLegalDescricao,
    enquadramentoArt75: classificarEnquadramentoArt75({
      modalidadeId,
      amparoLegalCodigo,
      amparoLegalNome,
      amparoLegalDescricao,
    }),
    orgaoCnpj:
      normalizeDocumentNumber(
        firstNonEmptyString(raw, ['orgaoEntidadeCnpj', 'cnpjOrgao']) ?? firstNonEmptyString(orgao, ['cnpj']),
      ) || null,
    orgaoRazaoSocial:
      firstNonEmptyString(raw, ['orgaoEntidadeRazaoSocial', 'razaoSocialOrgao', 'nomeOrgao']) ??
      firstNonEmptyString(orgao, ['razaoSocial']),
    uasgCodigo,
    uasgNome:
      firstNonEmptyString(raw, ['unidadeOrgaoNomeUnidade', 'nomeUnidade', 'nomeUasg']) ??
      firstNonEmptyString(unidade, ['nomeUnidade']),
    ufSigla:
      firstNonEmptyString(raw, ['unidadeOrgaoUfSigla', 'ufSigla', 'uf']) ??
      firstNonEmptyString(unidade, ['ufSigla']),
    municipioNome:
      firstNonEmptyString(raw, ['unidadeOrgaoMunicipioNome', 'municipioNome', 'municipio']) ??
      firstNonEmptyString(unidade, ['municipioNome']),
    valorTotalEstimado: firstNumber(raw, ['valorTotalEstimado', 'valorEstimadoTotal']),
    valorTotalHomologado: firstNumber(raw, ['valorTotalHomologado', 'valorHomologadoTotal']),
    srp: firstBoolean(raw, ['srp', 'sistemaRegistroPrecos']),
    contratacaoExcluida: firstBoolean(raw, ['contratacaoExcluida', 'excluida']),
    dataPublicacaoPncp: firstNonEmptyString(raw, ['dataPublicacaoPncp', 'dataInclusaoPncp', 'dataInclusao']),
    dataAberturaProposta: firstNonEmptyString(raw, ['dataAberturaPropostaPncp', 'dataAberturaProposta']),
    dataEncerramentoProposta: firstNonEmptyString(raw, ['dataEncerramentoPropostaPncp', 'dataEncerramentoProposta']),
    dataAtualizacaoPncp: firstNonEmptyString(raw, ['dataAtualizacaoPncp', 'dataAtualizacaoGlobalPncp', 'dataAtualizacao']),
    linkSistemaOrigem: firstNonEmptyString(raw, ['linkSistemaOrigem', 'linkProcessoEletronico']),
  };
}

export function mergeContratacoes14133(
  primary: Contratacao14133[],
  secondary: Contratacao14133[],
): Contratacao14133[] {
  const map = new Map<string, Contratacao14133>();
  for (const item of primary) {
    if (item.contratacaoExcluida) continue;
    map.set(item.key, item);
  }
  for (const extra of secondary) {
    if (extra.contratacaoExcluida) continue;
    const existing = map.get(extra.key);
    if (!existing) {
      map.set(extra.key, extra);
      continue;
    }
    map.set(extra.key, {
      ...existing,
      idCompra: existing.idCompra ?? extra.idCompra,
      numeroControlePncp: existing.numeroControlePncp ?? extra.numeroControlePncp,
      numeroCompra: existing.numeroCompra ?? extra.numeroCompra,
      processo: existing.processo ?? extra.processo,
      objetoCompra: existing.objetoCompra ?? extra.objetoCompra,
      modoDisputaNome: existing.modoDisputaNome ?? extra.modoDisputaNome,
      situacaoCompraNome: existing.situacaoCompraNome ?? extra.situacaoCompraNome,
      amparoLegalCodigo: existing.amparoLegalCodigo ?? extra.amparoLegalCodigo,
      amparoLegalNome: existing.amparoLegalNome ?? extra.amparoLegalNome,
      amparoLegalDescricao: existing.amparoLegalDescricao ?? extra.amparoLegalDescricao,
      enquadramentoArt75:
        existing.enquadramentoArt75 !== 'outro-amparo' ? existing.enquadramentoArt75 : extra.enquadramentoArt75,
      valorTotalEstimado: existing.valorTotalEstimado ?? extra.valorTotalEstimado,
      valorTotalHomologado: existing.valorTotalHomologado ?? extra.valorTotalHomologado,
      linkSistemaOrigem: existing.linkSistemaOrigem ?? extra.linkSistemaOrigem,
    });
  }
  return Array.from(map.values()).sort((a, b) =>
    (b.dataPublicacaoPncp ?? '').localeCompare(a.dataPublicacaoPncp ?? ''),
  );
}

export function mapItemContratacao14133(raw: ContratacaoRaw): ItemContratacao14133 {
  const idCompra = firstNonEmptyString(raw, ['idCompra', 'id_compra']);
  const idCompraItem = firstNonEmptyString(raw, ['idCompraItem', 'id_compra_item']);
  const numeroControlePncp = firstNonEmptyString(raw, ['numeroControlePNCP', 'numeroControlePncp', 'idContratacaoPncp']);
  const numeroItem = firstNumber(raw, ['numeroItemPncp', 'numeroItemCompra', 'numeroItem']);
  const rawTipo = firstNonEmptyString(raw, ['materialOuServico', 'tipoItem']);
  const materialOuServico: 'M' | 'S' | null =
    rawTipo?.toUpperCase().startsWith('M') ? 'M' : rawTipo?.toUpperCase().startsWith('S') ? 'S' : null;
  const quantidade = firstNumber(raw, ['quantidade', 'quantidadeItem']);
  const valorUnitarioEstimado = firstNumber(raw, ['valorUnitarioEstimado', 'valorUnitario']);
  const valorTotalRaw = firstNumber(raw, ['valorTotal', 'valorTotalEstimado']);
  const valorTotalEstimado =
    valorTotalRaw !== null
      ? valorTotalRaw
      : quantidade !== null && valorUnitarioEstimado !== null
        ? Math.round(quantidade * valorUnitarioEstimado * 100) / 100
        : null;

  const key = idCompraItem ?? `${numeroControlePncp ?? idCompra ?? 'compra'}-item-${numeroItem ?? '0'}`;

  return {
    key,
    idCompra,
    idCompraItem,
    numeroControlePncp,
    numeroItem,
    codItemCatalogo: firstNonEmptyString(raw, ['codItemCatalogo', 'codigoItemCatalogo', 'codigoItemCatmatCatser', 'codigoItem']),
    descricaoResumida: firstNonEmptyString(raw, ['descricaoResumida', 'descricaoItem', 'descricao', 'descicaoResumida']),
    materialOuServico,
    materialOuServicoNome: firstNonEmptyString(raw, ['materialOuServicoNome']) ?? (materialOuServico === 'M' ? 'Material' : materialOuServico === 'S' ? 'Serviço' : null),
    codigoGrupo: firstNonEmptyString(raw, ['codigoGrupo', 'codigoGrupoMaterial', 'codigoGrupoServico']),
    nomeGrupo: firstNonEmptyString(raw, ['nomeGrupo', 'nomeGrupoMaterial', 'nomeGrupoServico']),
    codigoClasse: firstNonEmptyString(raw, ['codigoClasse', 'codigoClasseMaterial', 'codigoClasseServico']),
    nomeClasse: firstNonEmptyString(raw, ['nomeClasse', 'nomeClasseMaterial', 'nomeClasseServico']),
    codigoPdm: firstNonEmptyString(raw, ['codigoPdm', 'codigoPdmMaterial']),
    nomePdm: firstNonEmptyString(raw, ['nomePdm', 'nomePdmMaterial']),
    codigoNcm: firstNonEmptyString(raw, ['codigoNCM', 'codigoNcm', 'ncmNbsCodigo']),
    unidadeMedida: firstNonEmptyString(raw, ['unidadeMedida', 'siglaUnidadeFornecimento']),
    quantidade,
    valorUnitarioEstimado,
    valorTotalEstimado,
    valorUnitarioResultado: firstNumber(raw, ['valorUnitarioResultado', 'valorUnitarioHomologado']),
    valorTotalResultado: firstNumber(raw, ['valorTotalResultado', 'valorTotalHomologado']),
    situacaoItemNome: firstNonEmptyString(raw, ['situacaoCompraItemNome', 'situacaoCompraItem', 'situacaoItem']),
    temResultado: firstBoolean(raw, ['temResultado']),
    tipoBeneficioNome: firstNonEmptyString(raw, ['tipoBeneficioNome', 'tipoBeneficio']),
    uasgCodigo: firstNonEmptyString(raw, ['unidadeOrgaoCodigoUnidade', 'codigoUnidade', 'codigoUasg']),
    orgaoCnpj: normalizeDocumentNumber(firstNonEmptyString(raw, ['orgaoEntidadeCnpj', 'cnpjOrgao'])) || null,
    dataInclusaoPncp: firstNonEmptyString(raw, ['dataInclusaoPncp', 'dataAtualizacaoPncp']),
  };
}

export function mapResultadoContratacao14133(raw: ContratacaoRaw): ResultadoContratacao14133 {
  const idCompra = firstNonEmptyString(raw, ['idCompra', 'id_compra']);
  const idCompraItem = firstNonEmptyString(raw, ['idCompraItem', 'id_compra_item']);
  const numeroControlePncp = firstNonEmptyString(raw, ['numeroControlePNCP', 'numeroControlePncp', 'idContratacaoPncp']);
  const numeroItem = firstNumber(raw, ['numeroItemPncp', 'numeroItemCompra', 'numeroItem']);
  const niFornecedor = normalizeDocumentNumber(firstNonEmptyString(raw, ['niFornecedor', 'cnpjFornecedor', 'cpfCnpjFornecedor'])) || null;
  const sequencialResultado = firstNonEmptyString(raw, ['sequencialResultado', 'ordemClassificacaoSrp']);

  const key = `${idCompraItem ?? numeroControlePncp ?? idCompra ?? 'res'}-${numeroItem ?? 0}-${niFornecedor ?? 'forn'}-${sequencialResultado ?? '1'}`;

  return {
    key,
    idCompra,
    idCompraItem,
    numeroControlePncp,
    numeroItem,
    descricaoItem: firstNonEmptyString(raw, ['descricaoItem', 'descricaoResumida', 'objetoCompra']),
    codItemCatalogo: firstNonEmptyString(raw, ['codItemCatalogo', 'codigoItemCatalogo', 'codigoItemCatmatCatser']),
    niFornecedor,
    nomeFornecedor: firstNonEmptyString(raw, ['nomeRazaoSocialFornecedor', 'nomeFornecedor', 'razaoSocialFornecedor']),
    porteFornecedorNome: firstNonEmptyString(raw, ['porteFornecedorNome', 'porteFornecedor']),
    situacaoResultadoNome: firstNonEmptyString(raw, ['situacaoCompraItemResultadoNome', 'situacaoResultado', 'situacaoCompraItemResultado']),
    quantidadeHomologada: firstNumber(raw, ['quantidadeHomologada', 'quantidade']),
    valorUnitarioHomologado: firstNumber(raw, ['valorUnitarioHomologado', 'valorUnitarioResultado']),
    valorTotalHomologado: firstNumber(raw, ['valorTotalHomologado', 'valorTotalResultado']),
    aplicacaoBeneficioMeepp: firstBoolean(raw, ['aplicacaoBeneficioMeepp', 'aplicacaoBeneficioMeEpp']),
    aplicacaoMargemPreferencia: firstBoolean(raw, ['aplicacaoMargemPreferencia']),
    aplicacaoCriterioDesempate: firstBoolean(raw, ['aplicacaoCriterioDesempate']),
    dataResultado: firstNonEmptyString(raw, ['dataResultado', 'dataResultadoPncp', 'dataInclusaoPncp']),
    uasgCodigo: firstNonEmptyString(raw, ['unidadeOrgaoCodigoUnidade', 'codigoUnidade', 'codigoUasg']),
    uasgNome: firstNonEmptyString(raw, ['unidadeOrgaoNomeUnidade', 'nomeUnidade', 'nomeUasg']),
    orgaoCnpj: normalizeDocumentNumber(firstNonEmptyString(raw, ['orgaoEntidadeCnpj', 'cnpjOrgao'])) || null,
    orgaoRazaoSocial: firstNonEmptyString(raw, ['orgaoEntidadeRazaoSocial', 'razaoSocialOrgao', 'nomeOrgao']),
    ufSigla: firstNonEmptyString(raw, ['unidadeOrgaoUfSigla', 'ufSigla', 'uf']),
  };
}

function isStatusCanceladoOuDeserto(status: string | null | undefined): boolean {
  if (!status) return false;
  const norm = normalizeSearchText(status);
  return /(cancelad|anulad|revogad|fracassad|desert|suspens)/.test(norm);
}

function resolveClassificacaoItem(item: ItemContratacao14133): {
  tipo: GrupoFracionamentoArt75['tipoClassificacao'];
  codigo: string | null;
  nome: string;
} {
  if (item.materialOuServico === 'M' && (item.codigoPdm || item.nomePdm)) {
    return {
      tipo: 'PDM',
      codigo: item.codigoPdm,
      nome: item.nomePdm ?? `PDM ${item.codigoPdm}`,
    };
  }
  if (item.codigoClasse || item.nomeClasse) {
    return {
      tipo: 'Classe',
      codigo: item.codigoClasse,
      nome: item.nomeClasse ?? `Classe ${item.codigoClasse}`,
    };
  }
  if (item.codigoPdm || item.nomePdm) {
    return {
      tipo: 'PDM',
      codigo: item.codigoPdm,
      nome: item.nomePdm ?? `PDM ${item.codigoPdm}`,
    };
  }
  if (item.codigoGrupo || item.nomeGrupo) {
    return {
      tipo: 'Grupo',
      codigo: item.codigoGrupo,
      nome: item.nomeGrupo ?? `Grupo ${item.codigoGrupo}`,
    };
  }
  if (item.codItemCatalogo) {
    return {
      tipo: 'Item',
      codigo: item.codItemCatalogo,
      nome: item.descricaoResumida ? `${item.codItemCatalogo} · ${item.descricaoResumida.slice(0, 60)}` : `Código ${item.codItemCatalogo}`,
    };
  }
  return {
    tipo: 'Sem Classificação',
    codigo: null,
    nome: 'Itens sem PDM/Classe informados na API',
  };
}

export function nivelAlertaPorPercentual(percentual: number): NivelAlertaFracionamento {
  if (percentual >= 85) return 'critico';
  if (percentual >= 60) return 'atencao';
  return 'ok';
}

export function calcularFracionamentoArt75(input: {
  ano: number;
  contratacoes: Contratacao14133[];
  itens: ItemContratacao14133[];
  resultados: ResultadoContratacao14133[];
}): ResumoFracionamentoArt75 {
  const limites = getLimitesArt75(input.ano);
  const dispensasValidas = input.contratacoes.filter(
    (c) =>
      c.modalidadeId === MODALIDADE_DISPENSA &&
      !c.contratacaoExcluida &&
      !isStatusCanceladoOuDeserto(c.situacaoCompraNome),
  );

  // Indice de resultados validos por idCompraItem e por (idCompra|pncp + numeroItem)
  const resultadoPorItemId = new Map<string, ResultadoContratacao14133[]>();
  const resultadoPorChave = new Map<string, ResultadoContratacao14133[]>();
  for (const res of input.resultados) {
    if (isStatusCanceladoOuDeserto(res.situacaoResultadoNome)) continue;
    if (res.idCompraItem) {
      const list = resultadoPorItemId.get(res.idCompraItem) ?? [];
      list.push(res);
      resultadoPorItemId.set(res.idCompraItem, list);
    }
    const parentIds = [res.idCompra, res.numeroControlePncp].filter(Boolean) as string[];
    for (const pid of parentIds) {
      if (res.numeroItem !== null) {
        const k = `${pid}#${res.numeroItem}`;
        const list = resultadoPorChave.get(k) ?? [];
        list.push(res);
        resultadoPorChave.set(k, list);
      }
    }
  }

  // Indice de itens por idCompra e por numeroControlePncp
  const itensPorCompra = new Map<string, ItemContratacao14133[]>();
  for (const item of input.itens) {
    const keys = new Set([item.idCompra, item.numeroControlePncp].filter(Boolean) as string[]);
    for (const k of keys) {
      const list = itensPorCompra.get(k) ?? [];
      list.push(item);
      itensPorCompra.set(k, list);
    }
  }

  let dispensasIncisoI = 0;
  let dispensasIncisoII = 0;
  let dispensasOutrosAmparos = 0;
  let dispensasSemItensDetalhados = 0;

  type Acc = {
    key: string;
    enquadramento: 'inciso-i' | 'inciso-ii';
    tipoClassificacao: GrupoFracionamentoArt75['tipoClassificacao'];
    codigoClassificacao: string | null;
    nomeClassificacao: string;
    materialOuServico: 'M' | 'S' | null;
    valorTotal: number;
    valorHomologado: number;
    valorEstimadoSemResultado: number;
    contratacoesKeys: Set<string>;
    ocorrencias: OcorrenciaFracionamento[];
  };

  const gruposMap = new Map<string, Acc>();

  const addOcorrencia = (
    enquadramento: 'inciso-i' | 'inciso-ii',
    classificacao: { tipo: GrupoFracionamentoArt75['tipoClassificacao']; codigo: string | null; nome: string },
    materialOuServico: 'M' | 'S' | null,
    ocorrencia: OcorrenciaFracionamento,
  ) => {
    const normKey = `${enquadramento}::${classificacao.tipo}::${classificacao.codigo ?? normalizeSearchText(classificacao.nome)}`;
    const existing = gruposMap.get(normKey);
    if (!existing) {
      gruposMap.set(normKey, {
        key: normKey,
        enquadramento,
        tipoClassificacao: classificacao.tipo,
        codigoClassificacao: classificacao.codigo,
        nomeClassificacao: classificacao.nome,
        materialOuServico,
        valorTotal: ocorrencia.valorConsiderado,
        valorHomologado: ocorrencia.origemValor === 'homologado' ? ocorrencia.valorConsiderado : 0,
        valorEstimadoSemResultado: ocorrencia.origemValor === 'estimado' ? ocorrencia.valorConsiderado : 0,
        contratacoesKeys: new Set([ocorrencia.contratacaoKey]),
        ocorrencias: [ocorrencia],
      });
    } else {
      existing.valorTotal += ocorrencia.valorConsiderado;
      if (ocorrencia.origemValor === 'homologado') existing.valorHomologado += ocorrencia.valorConsiderado;
      else existing.valorEstimadoSemResultado += ocorrencia.valorConsiderado;
      existing.contratacoesKeys.add(ocorrencia.contratacaoKey);
      existing.ocorrencias.push(ocorrencia);
    }
  };

  for (const dispensa of dispensasValidas) {
    if (dispensa.enquadramentoArt75 === 'inciso-i') {
      dispensasIncisoI += 1;
    } else if (dispensa.enquadramentoArt75 === 'inciso-ii') {
      dispensasIncisoII += 1;
    } else {
      dispensasOutrosAmparos += 1;
      continue;
    }

    const enquadramento = dispensa.enquadramentoArt75;

    // Coleta itens unicos vinculados a esta dispensa
    const rawItems: ItemContratacao14133[] = [];
    const seenItemKeys = new Set<string>();
    for (const lookupKey of [dispensa.idCompra, dispensa.numeroControlePncp].filter(Boolean) as string[]) {
      for (const item of itensPorCompra.get(lookupKey) ?? []) {
        if (seenItemKeys.has(item.key)) continue;
        seenItemKeys.add(item.key);
        rawItems.push(item);
      }
    }

    const validItems = rawItems.filter((item) => !isStatusCanceladoOuDeserto(item.situacaoItemNome));

    if (validItems.length === 0) {
      const valorHom = dispensa.valorTotalHomologado && dispensa.valorTotalHomologado > 0 ? dispensa.valorTotalHomologado : null;
      const valorEst = dispensa.valorTotalEstimado && dispensa.valorTotalEstimado > 0 ? dispensa.valorTotalEstimado : null;
      const valorConsiderado = valorHom ?? valorEst ?? 0;
      if (valorConsiderado > 0) {
        dispensasSemItensDetalhados += 1;
        addOcorrencia(
          enquadramento,
          {
            tipo: 'Sem Classificação',
            codigo: null,
            nome: 'Dispensas sem itens detalhados no período (revisar PDM)',
          },
          null,
          {
            contratacaoKey: dispensa.key,
            numeroCompra: dispensa.numeroCompra,
            anoCompra: dispensa.anoCompra,
            processo: dispensa.processo,
            objetoCompra: dispensa.objetoCompra,
            dataPublicacaoPncp: dispensa.dataPublicacaoPncp,
            amparoLegalNome: dispensa.amparoLegalNome,
            numeroItem: null,
            codItemCatalogo: null,
            descricaoItem: dispensa.objetoCompra,
            valorConsiderado,
            origemValor: valorHom !== null ? 'homologado' : 'estimado',
            fornecedorNome: null,
            fornecedorNi: null,
          },
        );
      }
      continue;
    }

    for (const item of validItems) {
      const resultadosItem =
        (item.idCompraItem ? resultadoPorItemId.get(item.idCompraItem) : undefined) ??
        (item.idCompra && item.numeroItem !== null ? resultadoPorChave.get(`${item.idCompra}#${item.numeroItem}`) : undefined) ??
        (item.numeroControlePncp && item.numeroItem !== null
          ? resultadoPorChave.get(`${item.numeroControlePncp}#${item.numeroItem}`)
          : undefined) ??
        [];

      const somaResultados = resultadosItem.reduce((acc, r) => acc + (r.valorTotalHomologado ?? 0), 0);
      const valorHomologadoItem =
        somaResultados > 0
          ? somaResultados
          : item.valorTotalResultado && item.valorTotalResultado > 0
            ? item.valorTotalResultado
            : null;
      const valorEstimadoItem = item.valorTotalEstimado && item.valorTotalEstimado > 0 ? item.valorTotalEstimado : null;
      const valorConsiderado = valorHomologadoItem ?? valorEstimadoItem ?? 0;
      if (valorConsiderado <= 0) continue;

      const classificacao = resolveClassificacaoItem(item);
      addOcorrencia(enquadramento, classificacao, item.materialOuServico, {
        contratacaoKey: dispensa.key,
        numeroCompra: dispensa.numeroCompra,
        anoCompra: dispensa.anoCompra,
        processo: dispensa.processo,
        objetoCompra: dispensa.objetoCompra,
        dataPublicacaoPncp: dispensa.dataPublicacaoPncp,
        amparoLegalNome: dispensa.amparoLegalNome,
        numeroItem: item.numeroItem,
        codItemCatalogo: item.codItemCatalogo,
        descricaoItem: item.descricaoResumida ?? dispensa.objetoCompra,
        valorConsiderado,
        origemValor: valorHomologadoItem !== null ? 'homologado' : 'estimado',
        fornecedorNome: resultadosItem[0]?.nomeFornecedor ?? null,
        fornecedorNi: resultadosItem[0]?.niFornecedor ?? null,
      });
    }
  }

  const grupos: GrupoFracionamentoArt75[] = Array.from(gruposMap.values())
    .map((acc) => {
      const tetoLegal = acc.enquadramento === 'inciso-i' ? limites.incisoI : limites.incisoII;
      const valorTotal = Math.round(acc.valorTotal * 100) / 100;
      const percentualTeto = tetoLegal > 0 ? Math.round((valorTotal / tetoLegal) * 1000) / 10 : 0;
      const saldoRestante = Math.round((tetoLegal - valorTotal) * 100) / 100;
      return {
        key: acc.key,
        enquadramento: acc.enquadramento,
        tipoClassificacao: acc.tipoClassificacao,
        codigoClassificacao: acc.codigoClassificacao,
        nomeClassificacao: acc.nomeClassificacao,
        materialOuServico: acc.materialOuServico,
        valorTotal,
        valorHomologado: Math.round(acc.valorHomologado * 100) / 100,
        valorEstimadoSemResultado: Math.round(acc.valorEstimadoSemResultado * 100) / 100,
        tetoLegal,
        percentualTeto,
        saldoRestante,
        nivelAlerta: nivelAlertaPorPercentual(percentualTeto),
        contratacoesCount: acc.contratacoesKeys.size,
        itensCount: acc.ocorrencias.length,
        ocorrencias: acc.ocorrencias.sort((a, b) => b.valorConsiderado - a.valorConsiderado),
      };
    })
    .sort((a, b) => b.percentualTeto - a.percentualTeto || b.valorTotal - a.valorTotal);

  const totalIncisoI = Math.round(
    grupos.filter((g) => g.enquadramento === 'inciso-i').reduce((acc, g) => acc + g.valorTotal, 0) * 100,
  ) / 100;
  const totalIncisoII = Math.round(
    grupos.filter((g) => g.enquadramento === 'inciso-ii').reduce((acc, g) => acc + g.valorTotal, 0) * 100,
  ) / 100;

  return {
    ano: input.ano,
    limites,
    dispensasAnalisadas: dispensasValidas.length,
    dispensasIncisoI,
    dispensasIncisoII,
    dispensasOutrosAmparos,
    dispensasSemItensDetalhados,
    totalIncisoI,
    totalIncisoII,
    gruposCriticos: grupos.filter((g) => g.nivelAlerta === 'critico').length,
    gruposAtencao: grupos.filter((g) => g.nivelAlerta === 'atencao').length,
    grupos,
  };
}

export function buildDossieFornecedor(
  niFornecedor: string,
  resultados: ResultadoContratacao14133[],
): DossieFornecedorResumo {
  const cleanNi = normalizeDocumentNumber(niFornecedor);
  const validos = resultados.filter((r) => !isStatusCanceladoOuDeserto(r.situacaoResultadoNome));
  const comprasSet = new Set<string>();
  const porOrgaoMap = new Map<
    string,
    { orgaoCnpj: string; orgaoNome: string; uasgs: Set<string>; itensCount: number; valorTotal: number }
  >();

  let totalHomologado = 0;
  let itensComBeneficioMeepp = 0;
  let nomeFornecedor: string | null = null;
  let porteFornecedorNome: string | null = null;

  for (const res of validos) {
    if (!nomeFornecedor && res.nomeFornecedor) nomeFornecedor = res.nomeFornecedor;
    if (!porteFornecedorNome && res.porteFornecedorNome) porteFornecedorNome = res.porteFornecedorNome;
    const valor = res.valorTotalHomologado ?? 0;
    totalHomologado += valor;
    if (res.aplicacaoBeneficioMeepp) itensComBeneficioMeepp += 1;
    const compraKey = res.numeroControlePncp ?? res.idCompra;
    if (compraKey) comprasSet.add(compraKey);

    const orgaoKey = res.orgaoCnpj ?? res.uasgCodigo ?? 'desconhecido';
    const orgaoNome = res.orgaoRazaoSocial ?? res.uasgNome ?? `Órgão ${orgaoKey}`;
    const bucket = porOrgaoMap.get(orgaoKey) ?? {
      orgaoCnpj: orgaoKey,
      orgaoNome,
      uasgs: new Set<string>(),
      itensCount: 0,
      valorTotal: 0,
    };
    if (res.uasgCodigo) bucket.uasgs.add(res.uasgCodigo);
    bucket.itensCount += 1;
    bucket.valorTotal += valor;
    porOrgaoMap.set(orgaoKey, bucket);
  }

  const porOrgao = Array.from(porOrgaoMap.values())
    .map((entry) => ({
      orgaoCnpj: entry.orgaoCnpj,
      orgaoNome: entry.orgaoNome,
      uasgs: Array.from(entry.uasgs),
      itensCount: entry.itensCount,
      valorTotal: Math.round(entry.valorTotal * 100) / 100,
    }))
    .sort((a, b) => b.valorTotal - a.valorTotal);

  return {
    niFornecedor: cleanNi,
    nomeFornecedor,
    porteFornecedorNome,
    totalHomologado: Math.round(totalHomologado * 100) / 100,
    itensVencidosCount: validos.length,
    comprasDistintasCount: comprasSet.size,
    orgaosDistintosCount: porOrgao.length,
    itensComBeneficioMeepp,
    porOrgao,
    resultados: validos.sort((a, b) => (b.dataResultado ?? '').localeCompare(a.dataResultado ?? '')),
  };
}
