export type IrpRaw = Record<string, unknown>;

export type IrpSituacao = 'Aberta' | 'Em Divulgação NDC' | 'Finalizada';
export type IrpManifestacaoSituacao = 'Em Análise' | 'Aceita' | 'Recusada';
export type IrpTipoItem = 'Material' | 'Serviço';

export type IrpArtefatoDigital = {
  tipo: string | null;
  sequencial: number | null;
  ano: number | null;
  numeroDocumento: string | null;
  statusCodigo: string | null;
  data: string | null;
  raw: IrpRaw;
};

export type IrpResumo = {
  key: string;
  uasgGerenciadora: string;
  nomeUasgGerenciadora: string | null;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp: string;
  quantidadeArtefatosDigitais: number;
  artefatosDigitais: IrpArtefatoDigital[];
  contratacao: string | null;
  tipoContratacao: string | null;
  titulo: string | null;
  valorEstimado: number | null;
  dataAbertura: string | null;
  dataConclusaoEstimada: string | null;
  dataFimValidadeAta: string | null;
  situacao: string | null;
};

export type IrpDetalhe = {
  key: string;
  uasgGerenciadora: string;
  nomeUasgGerenciadora: string | null;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp: string;
  contratacao: string | null;
  tipoContratacao: string | null;
  titulo: string | null;
  categoria: string | null;
  tipoObjeto: string | null;
  descricaoObjeto: string | null;
  criterioJulgamento: string | null;
  modoDisputa: string | null;
  formaRealizacao: string | null;
  regimeExecucao: string | null;
  fundamentoLegal: string | null;
  numeroProcesso: string | null;
  numeroControleInternoUasg: string | null;
  possuiProcessoEletronico: boolean | null;
  linkProcessoEletronicoJustificativa: string | null;
  compraSrp: boolean | null;
  permitirAdesao: boolean | null;
  adesaoAta: number | null;
  tratamentoEspecificoSrp: string | null;
  orcamentoSigiloso: boolean | null;
  participacaoPreferencialMeEpp: boolean | null;
  contratacaoInternacional: boolean | null;
  moedaCompra: string | null;
  valorEstimado: number | null;
  valorContrapartida: number | null;
  valorCotacao: number | null;
  dataCotacao: string | null;
  numeroContrato: string | null;
  outrasOrigens: string | null;
  tiposRecurso: string[];
  prazoEtapaLances: string | null;
  informacoesComplementares: string | null;
  justificativaNaoPlanejada: string | null;
  justificativaRealizacaoPresencial: string | null;
  quantidadeArtefatosDigitais: number;
  artefatosDigitais: IrpArtefatoDigital[];
  dataHoraRegistro: string | null;
  dataAbertura: string | null;
  dataEstimadaConclusaoProcessoManifestacao: string | null;
  dataEstimadaInicioProcessoContratacao: string | null;
  dataEstimadaConclusaoProcessoContratacao: string | null;
  dataHoraInicioRecebimentoPropostas: string | null;
  dataHoraFimRecebimentoPropostas: string | null;
  dataHoraFinalizacao: string | null;
  dataFimValidadeAta: string | null;
  situacao: string | null;
};

export type IrpItem = {
  key: string;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroItem: number;
  numeroGrupo: number | null;
  apelidoGrupo: string | null;
  apelidoItem: string | null;
  classeGrupo: string | null;
  codigoItem: string | null;
  tipoItem: string | null;
  nomeItem: string | null;
  descricaoItem: string | null;
  unidadeFornecimento: string | null;
  codigoNbs: string | null;
  codigoNcm: string | null;
  criterioJulgamento: string | null;
  criterioJulgamentoGrupo: string | null;
  tipoVariacao: string | null;
  intervaloMinimoLances: number | null;
  quantidadeMinimaAquisicao: number | null;
  quantidadeTotal: number | null;
  valorEstimadoUnitario: number | null;
  valorEstimadoTotal: number | null;
  valorTotalGrupo: number | null;
  orcamentoSigiloso: boolean | null;
  possuiBeneficioCadastrado: boolean | null;
  utilizaBeneficioMeEpp: boolean | null;
  tipoBeneficio: string | null;
  tipoBeneficioGrupo: string | null;
  utilizarMargemPreferencia: boolean | null;
  margemPreferenciaGrupo: boolean | null;
  margemPreferenciaNormal: number | null;
  margemPreferenciaAdicional: number | null;
  exigenciaConteudoNacional: boolean | null;
  percentualMinimoSubcontratacao: number | null;
  percentualMaximoSubcontratacao: number | null;
  numeroItemOrigemDesdobramento: number | null;
  numeroItemParticipacaoAberta: number | null;
  numeroItemParticipacaoExclusiva: number | null;
};

export type IrpLocalEntregaItem = {
  key: string;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroItem: number;
  uasgEntrega: string | null;
  nomeUasgEntrega: string | null;
  uf: string | null;
  municipio: string | null;
  logradouro: string | null;
  numero: number | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  quantidade: number | null;
  participacaoAberta: number | null;
  participacaoExclusiva: number | null;
};

export type IrpManifestacao = {
  key: string;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  idManifestacao: number;
  numeroItem: number | null;
  uasgParticipante: string | null;
  nomeUasgParticipante: string | null;
  situacao: string | null;
  quantidadeTotal: number | null;
  participacaoAberta: number | null;
  participacaoExclusiva: number | null;
  dataHoraRegistro: string | null;
  dataAvaliacao: string | null;
  justificativaAvaliacao: string | null;
  geradaAoDesdobrarItem: boolean | null;
  pca: string | null;
};

export type IrpLocalEntregaManifestacao = {
  key: string;
  idManifestacao: number;
  numeroUasgEntrega: string | null;
  nomeUasgEntrega: string | null;
  uf: string | null;
  municipio: string | null;
  logradouro: string | null;
  numero: number | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  quantidade: number | null;
  valorTotal: number | null;
};

export type IrpPageResult<T> = {
  resultado: T[];
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
};

function asRecord(value: unknown): IrpRaw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as IrpRaw) : {};
}

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (!text) return null;
  const parsed = text.includes(',') ? Number(text.replace(/\./g, '').replace(',', '.')) : Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function bool(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return null;
}

function strArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item)).filter((item): item is string => Boolean(item));
}

function mapArtefatosDigitais(value: unknown): IrpArtefatoDigital[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const raw = asRecord(entry);
    return {
      tipo: str(raw.tipo ?? raw.tipoArtefato ?? raw.nomeTipo),
      sequencial: num(raw.sequencial),
      ano: num(raw.ano),
      numeroDocumento: str(raw.numeroDocumento ?? raw.numero),
      statusCodigo: str(raw.codigoStatus ?? raw.status),
      data: str(raw.data ?? raw.dataHora),
      raw,
    };
  });
}

export const BRASIL_UFS: ReadonlyArray<{ sigla: string; nome: string }> = [
  { sigla: 'AC', nome: 'Acre' },
  { sigla: 'AL', nome: 'Alagoas' },
  { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' },
  { sigla: 'BA', nome: 'Bahia' },
  { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' },
  { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' },
  { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' },
  { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' },
  { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' },
  { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' },
  { sigla: 'RR', nome: 'Roraima' },
  { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' },
  { sigla: 'SE', nome: 'Sergipe' },
  { sigla: 'TO', nome: 'Tocantins' },
];

const BRASIL_UF_SET = new Set(BRASIL_UFS.map((item) => item.sigla));

export function normalizeIrpUf(value: unknown): string | null {
  const normalized = String(value ?? '').trim().toUpperCase();
  return BRASIL_UF_SET.has(normalized) ? normalized : null;
}

export function normalizeUasgCodePadded(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits || digits.length > 6) return null;
  return digits.padStart(6, '0');
}

export function normalizeIrpUasg(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length === 6 ? digits : null;
}

export function buildIrpKey(uasgGerenciadora: string, anoIrp: number, sequencialIrp: number): string {
  return `${uasgGerenciadora}-${anoIrp}-${sequencialIrp}`;
}

export function mapIrpResumo(input: unknown): IrpResumo | null {
  const raw = asRecord(input);
  const uasgGerenciadora = str(raw.uasgGerenciadora);
  const anoIrp = num(raw.anoIrp);
  const sequencialIrp = num(raw.sequencialIrp);
  if (!uasgGerenciadora || anoIrp === null || sequencialIrp === null) return null;
  return {
    key: buildIrpKey(uasgGerenciadora, anoIrp, sequencialIrp),
    uasgGerenciadora,
    nomeUasgGerenciadora: str(raw.nomeUasgGerenciadora),
    anoIrp,
    sequencialIrp,
    numeroIrp: str(raw.numeroIrp) ?? `${sequencialIrp}/${anoIrp}`,
    quantidadeArtefatosDigitais: num(raw.quantidadeArtefatosDigitais) ?? 0,
    artefatosDigitais: mapArtefatosDigitais(raw.artefatosDigitais),
    contratacao: str(raw.contratacao),
    tipoContratacao: str(raw.tipoContratacao),
    titulo: str(raw.titulo),
    valorEstimado: num(raw.valorEstimado),
    dataAbertura: str(raw.dataAbertura),
    dataConclusaoEstimada: str(raw.dataConclusaoEstimada),
    dataFimValidadeAta: str(raw.dataFimValidadeAta),
    situacao: str(raw.situacao),
  };
}

export function mapIrpDetalhe(input: unknown): IrpDetalhe | null {
  const raw = asRecord(input);
  const uasgGerenciadora = str(raw.uasgGerenciadora);
  const anoIrp = num(raw.anoIrp);
  const sequencialIrp = num(raw.sequencialIrp);
  if (!uasgGerenciadora || anoIrp === null || sequencialIrp === null) return null;
  return {
    key: buildIrpKey(uasgGerenciadora, anoIrp, sequencialIrp),
    uasgGerenciadora,
    nomeUasgGerenciadora: str(raw.nomeUasgGerenciadora),
    anoIrp,
    sequencialIrp,
    numeroIrp: str(raw.numeroIrp) ?? `${sequencialIrp}/${anoIrp}`,
    contratacao: str(raw.contratacao),
    tipoContratacao: str(raw.tipoContratacao),
    titulo: str(raw.titulo),
    categoria: str(raw.categoria),
    tipoObjeto: str(raw.tipoObjeto),
    descricaoObjeto: str(raw.descricaoObjeto),
    criterioJulgamento: str(raw.criterioJulgamento),
    modoDisputa: str(raw.modoDisputa),
    formaRealizacao: str(raw.formaRealizacao),
    regimeExecucao: str(raw.regimeExecucao),
    fundamentoLegal: str(raw.fundamentoLegal),
    numeroProcesso: str(raw.numeroProcesso),
    numeroControleInternoUasg: str(raw.numeroControleInternoUasg),
    possuiProcessoEletronico: bool(raw.possuiProcessoEletronico),
    linkProcessoEletronicoJustificativa: str(raw.linkProcessoEletronicoJustificativa),
    compraSrp: bool(raw.compraSrp),
    permitirAdesao: bool(raw.permitirAdesao),
    adesaoAta: num(raw.adesaoAta),
    tratamentoEspecificoSrp: str(raw.tratamentoEspecificoSrp),
    orcamentoSigiloso: bool(raw.orcamentoSigiloso),
    participacaoPreferencialMeEpp: bool(raw.participacaoPreferencialMeEpp),
    contratacaoInternacional: bool(raw.contratacaoInternacional),
    moedaCompra: str(raw.moedaCompra),
    valorEstimado: num(raw.valorEstimado),
    valorContrapartida: num(raw.valorContrapartida),
    valorCotacao: num(raw.valorCotacao),
    dataCotacao: str(raw.dataCotacao),
    numeroContrato: str(raw.numeroContrato),
    outrasOrigens: str(raw.outrasOrigens),
    tiposRecurso: strArray(raw.tiposRecurso),
    prazoEtapaLances: str(raw.prazoEtapaLances),
    informacoesComplementares: str(raw.informacoesComplementares),
    justificativaNaoPlanejada: str(raw.justificativaNaoPlanejada),
    justificativaRealizacaoPresencial: str(raw.justificativaRealizacaoPresencial),
    quantidadeArtefatosDigitais: num(raw.quantidadeArtefatosDigitais) ?? 0,
    artefatosDigitais: mapArtefatosDigitais(raw.artefatosDigitais),
    dataHoraRegistro: str(raw.dataHoraRegistro),
    dataAbertura: str(raw.dataAbertura),
    dataEstimadaConclusaoProcessoManifestacao: str(raw.dataEstimadaConclusaoProcessoManifestacao),
    dataEstimadaInicioProcessoContratacao: str(raw.dataEstimadaInicioProcessoContratacao),
    dataEstimadaConclusaoProcessoContratacao: str(raw.dataEstimadaConclusaoProcessoContratacao),
    dataHoraInicioRecebimentoPropostas: str(raw.dataHoraInicioRecebimentoPropostas),
    dataHoraFimRecebimentoPropostas: str(raw.dataHoraFimRecebimentoPropostas),
    dataHoraFinalizacao: str(raw.dataHoraFinalizacao),
    dataFimValidadeAta: str(raw.dataFimValidadeAta),
    situacao: str(raw.situacao),
  };
}

export function mapIrpItem(input: unknown): IrpItem | null {
  const raw = asRecord(input);
  const uasgGerenciadora = str(raw.uasgGerenciadora);
  const anoIrp = num(raw.anoIrp);
  const sequencialIrp = num(raw.sequencialIrp);
  const numeroItem = num(raw.numeroItem);
  if (!uasgGerenciadora || anoIrp === null || sequencialIrp === null || numeroItem === null) return null;
  return {
    key: `${buildIrpKey(uasgGerenciadora, anoIrp, sequencialIrp)}-item-${numeroItem}`,
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    numeroItem,
    numeroGrupo: num(raw.numeroGrupo),
    apelidoGrupo: str(raw.apelidoGrupo),
    apelidoItem: str(raw.apelidoItem),
    classeGrupo: str(raw.classeGrupo),
    codigoItem: str(raw.codigoItem),
    tipoItem: str(raw.tipoItem),
    nomeItem: str(raw.nomeItem),
    descricaoItem: str(raw.descricaoItem),
    unidadeFornecimento: str(raw.unidadeFornecimento),
    codigoNbs: str(raw.codigoNbs),
    codigoNcm: str(raw.codigoNcm),
    criterioJulgamento: str(raw.criterioJulgamento),
    criterioJulgamentoGrupo: str(raw.criterioJulgamentoGrupo),
    tipoVariacao: str(raw.tipoVariacao),
    intervaloMinimoLances: num(raw.intervaloMinimoLances),
    quantidadeMinimaAquisicao: num(raw.quantidadeMinimaAquisicao),
    quantidadeTotal: num(raw.quantidadeTotal),
    valorEstimadoUnitario: num(raw.valorEstimadoUnitario),
    valorEstimadoTotal: num(raw.valorEstimadoTotal),
    valorTotalGrupo: num(raw.valorTotalGrupo),
    orcamentoSigiloso: bool(raw.orcamentoSigiloso),
    possuiBeneficioCadastrado: bool(raw.possuiBeneficioCadastrado),
    utilizaBeneficioMeEpp: bool(raw.utilizaBeneficioMeEpp ?? raw.utilizarTipoBeneficio),
    tipoBeneficio: str(raw.tipoBeneficio),
    tipoBeneficioGrupo: str(raw.tipoBeneficioGrupo),
    utilizarMargemPreferencia: bool(raw.utilizarMargemPreferencia),
    margemPreferenciaGrupo: bool(raw.margemPreferenciaGrupo),
    margemPreferenciaNormal: num(raw.margemPreferenciaNormal),
    margemPreferenciaAdicional: num(raw.margemPreferenciaAdicional),
    exigenciaConteudoNacional: bool(raw.exigenciaConteudoNacional),
    percentualMinimoSubcontratacao: num(raw.percentualMinimoSubcontratacao),
    percentualMaximoSubcontratacao: num(raw.percentualMaximoSubcontratacao),
    numeroItemOrigemDesdobramento: num(raw.numeroItemOrigemDesdobramento),
    numeroItemParticipacaoAberta: num(raw.numeroItemParticipacaoAberta),
    numeroItemParticipacaoExclusiva: num(raw.numeroItemParticipacaoExclusiva),
  };
}

export function mapIrpLocalEntregaItem(input: unknown, index = 0): IrpLocalEntregaItem | null {
  const raw = asRecord(input);
  const uasgGerenciadora = str(raw.uasgGerenciadora);
  const anoIrp = num(raw.anoIrp);
  const sequencialIrp = num(raw.sequencialIrp);
  const numeroItem = num(raw.numeroItem);
  if (!uasgGerenciadora || anoIrp === null || sequencialIrp === null || numeroItem === null) return null;
  const uasgEntrega = str(raw.uasgEntrega);
  const cep = str(raw.cep);
  return {
    key: `${buildIrpKey(uasgGerenciadora, anoIrp, sequencialIrp)}-i${numeroItem}-${uasgEntrega ?? 'local'}-${cep ?? index}-${index}`,
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    numeroItem,
    uasgEntrega,
    nomeUasgEntrega: str(raw.nomeUasgEntrega),
    uf: str(raw.uf),
    municipio: str(raw.municipio),
    logradouro: str(raw.logradouro),
    numero: num(raw.numero),
    complemento: str(raw.complemento),
    bairro: str(raw.bairro),
    cep,
    quantidade: num(raw.quantidade),
    participacaoAberta: num(raw.participacaoAberta),
    participacaoExclusiva: num(raw.participacaoExclusiva),
  };
}

export function mapIrpManifestacao(input: unknown): IrpManifestacao | null {
  const raw = asRecord(input);
  const uasgGerenciadora = str(raw.uasgGerenciadora);
  const anoIrp = num(raw.anoIrp);
  const sequencialIrp = num(raw.sequencialIrp);
  const idManifestacao = num(raw.idManifestacao);
  if (!uasgGerenciadora || anoIrp === null || sequencialIrp === null || idManifestacao === null) return null;
  return {
    key: `${idManifestacao}-${num(raw.numeroItem) ?? 'all'}`,
    uasgGerenciadora,
    anoIrp,
    sequencialIrp,
    idManifestacao,
    numeroItem: num(raw.numeroItem),
    uasgParticipante: str(raw.uasgParticipante),
    nomeUasgParticipante: str(raw.nomeUasgParticipante),
    situacao: str(raw.situacao),
    quantidadeTotal: num(raw.quantidadeTotal),
    participacaoAberta: num(raw.participacaoAberta),
    participacaoExclusiva: num(raw.participacaoExclusiva),
    dataHoraRegistro: str(raw.dataHoraRegistro),
    dataAvaliacao: str(raw.dataAvaliacao),
    justificativaAvaliacao: str(raw.justificativaAvaliacao),
    geradaAoDesdobrarItem: bool(raw.geradaAoDesdobrarItem),
    pca: str(raw.pca),
  };
}

export function mapIrpLocalEntregaManifestacao(input: unknown, index = 0): IrpLocalEntregaManifestacao | null {
  const raw = asRecord(input);
  const idManifestacao = num(raw.idManifestacao);
  if (idManifestacao === null) return null;
  const numeroUasgEntrega = str(raw.numeroUasgEntrega ?? raw.uasgEntrega);
  const cep = str(raw.cep);
  return {
    key: `${idManifestacao}-${numeroUasgEntrega ?? 'local'}-${cep ?? index}-${index}`,
    idManifestacao,
    numeroUasgEntrega,
    nomeUasgEntrega: str(raw.nomeUasgEntrega),
    uf: str(raw.uf),
    municipio: str(raw.municipio),
    logradouro: str(raw.logradouro),
    numero: num(raw.numero),
    complemento: str(raw.complemento),
    bairro: str(raw.bairro),
    cep,
    quantidade: num(raw.quantidade),
    valorTotal: num(raw.valorTotal),
  };
}

export type IrpSituacaoTone = 'open' | 'ndc' | 'finished' | 'unknown';
export type IrpManifestacaoTone = 'accepted' | 'pending' | 'rejected' | 'unknown';

export function getIrpSituacaoTone(situacao: string | null | undefined): IrpSituacaoTone {
  const normalized = normalizeTexto(situacao ?? '');
  if (!normalized) return 'unknown';
  if (normalized.includes('aberta')) return 'open';
  if (normalized.includes('divulgacao') || normalized.includes('ndc')) return 'ndc';
  if (normalized.includes('finalizada')) return 'finished';
  return 'unknown';
}

export function getManifestacaoTone(situacao: string | null | undefined): IrpManifestacaoTone {
  const normalized = normalizeTexto(situacao ?? '');
  if (!normalized) return 'unknown';
  if (normalized.includes('aceita')) return 'accepted';
  if (normalized.includes('analise')) return 'pending';
  if (normalized.includes('recusada') || normalized.includes('rejeitada')) return 'rejected';
  return 'unknown';
}

export function diasParaConclusaoIrp(dataConclusaoEstimada: string | null | undefined, today = new Date()): number | null {
  if (!dataConclusaoEstimada) return null;
  const end = Date.parse(`${dataConclusaoEstimada.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(end)) return null;
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((end - start) / 86_400_000);
}

export function isIrpPrazoEncerrado(
  irp: Pick<IrpResumo, 'situacao' | 'dataConclusaoEstimada'>,
  today = new Date(),
): boolean {
  if (getIrpSituacaoTone(irp.situacao) !== 'open') return false;
  const dias = diasParaConclusaoIrp(irp.dataConclusaoEstimada, today);
  return dias !== null && dias < 0;
}

export function parseIrpKey(
  key: string | null | undefined,
): { uasgGerenciadora: string; anoIrp: number; sequencialIrp: number } | null {
  const trimmed = String(key ?? '').trim();
  const match = trimmed.match(/^(\d{6})-(\d{4})-(\d{1,6})$/);
  if (!match) return null;
  const uasgGerenciadora = match[1];
  const anoIrp = Number(match[2]);
  const sequencialIrp = Number(match[3]);
  if (!Number.isInteger(anoIrp) || anoIrp < 2000 || anoIrp > 2100) return null;
  if (!Number.isInteger(sequencialIrp) || sequencialIrp <= 0) return null;
  return { uasgGerenciadora, anoIrp, sequencialIrp };
}

export function detectarMudancaStatusIrp(
  situacaoAnterior: string | null | undefined,
  situacaoAtual: string | null | undefined,
): { mudou: boolean; anterior: string | null; nova: string | null } {
  const anterior = str(situacaoAnterior);
  const nova = str(situacaoAtual);
  if (!anterior || !nova) return { mudou: false, anterior, nova };
  return {
    mudou: normalizeTexto(anterior) !== normalizeTexto(nova),
    anterior,
    nova,
  };
}

export function formatPrazoManifestacao(
  dias: number | null | undefined,
  situacao: string | null | undefined,
): string | null {
  if (getIrpSituacaoTone(situacao) === 'finished') return null;
  if (dias === null || dias === undefined) return null;
  if (dias < 0) return `Prazo encerrado há ${Math.abs(dias)} dia(s)`;
  if (dias === 0) return 'Encerra hoje';
  if (dias === 1) return 'Encerra amanhã';
  return `Encerra em ${dias} dias`;
}

export function formatCep(cep: string | null | undefined): string | null {
  const digits = String(cep ?? '').replace(/\D/g, '');
  if (digits.length !== 8) return cep ? String(cep) : null;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function formatEnderecoEntrega(local: {
  logradouro: string | null;
  numero: number | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cep: string | null;
}): string {
  const logradouro = [
    local.logradouro,
    local.numero !== null ? `nº ${local.numero}` : null,
    local.complemento,
    local.bairro,
  ].filter(Boolean).join(', ');
  const cidadeUf = [local.municipio, local.uf].filter(Boolean).join('/');
  const cep = formatCep(local.cep);
  return [logradouro, cidadeUf, cep ? `CEP ${cep}` : null].filter(Boolean).join(' · ') || '-';
}

export function formatDataHoraCurta(value: string | null | undefined): string {
  if (!value) return '-';
  if (value.length <= 10) {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  }
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
  return value;
}

function normalizeTexto(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function matchesIrpSearch(irp: IrpResumo, query: string): boolean {
  const needle = normalizeTexto(query);
  if (!needle) return true;
  const haystack = normalizeTexto([
    irp.titulo,
    irp.numeroIrp,
    irp.contratacao,
    irp.uasgGerenciadora,
    irp.nomeUasgGerenciadora,
    irp.tipoContratacao,
    irp.situacao,
  ].filter(Boolean).join(' '));
  return needle.split(/\s+/).every((part) => haystack.includes(part));
}

export function sortIrpsByAberturaDesc(irps: IrpResumo[]): IrpResumo[] {
  return irps.slice().sort((a, b) => {
    const dateA = a.dataAbertura ?? '';
    const dateB = b.dataAbertura ?? '';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    if (a.anoIrp !== b.anoIrp) return b.anoIrp - a.anoIrp;
    return b.sequencialIrp - a.sequencialIrp;
  });
}

export type IrpManifestacoesResumo = {
  total: number;
  aceitas: number;
  emAnalise: number;
  recusadas: number;
  quantidadeTotal: number;
  uasgsUnicas: number;
};

export type IrpAcompanhamento = {
  id: string;
  key: string;
  campusUasg: string;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp: string;
  nomeUasgGerenciadora: string | null;
  titulo: string | null;
  observacao: string | null;
  ultimaSituacao: string | null;
  ultimaDataConclusao: string | null;
  ultimaVerificacaoEm: string | null;
  createdAt: string;
};

export type IrpStatusEvento = {
  id: string;
  key: string;
  campusUasg: string;
  acompanhamentoId: string | null;
  uasgGerenciadora: string;
  anoIrp: number;
  sequencialIrp: number;
  numeroIrp: string;
  nomeUasgGerenciadora: string | null;
  titulo: string | null;
  situacaoAnterior: string | null;
  situacaoNova: string;
  detectedAt: string;
};

export type IrpParticipacaoResumo = {
  irp: IrpResumo;
  origem: 'ifrn' | 'acompanhada' | 'externa';
  acompanhada: boolean;
  totalManifestacoes: number;
  itensManifestados: number;
  aceitas: number;
  emAnalise: number;
  recusadas: number;
  quantidadeTotal: number;
  ultimaAvaliacao: string | null;
  ultimoRegistro: string | null;
};

/**
 * Aceita codigos como "160455-73/2026", "160455 73/2026" ou "160455-00073/2026"
 * e devolve a chave estruturada da IRP para acompanhamento manual.
 */
export function parseIrpCodigoManual(
  input: string,
): { uasgGerenciadora: string; sequencialIrp: number; anoIrp: number } | null {
  const trimmed = String(input ?? '').trim();
  const match = trimmed.match(/^(\d{6})[\s\-/:]+(\d{1,6})\/(\d{4})$/);
  if (!match) return null;
  const uasgGerenciadora = match[1];
  const sequencialIrp = Number(match[2]);
  const anoIrp = Number(match[3]);
  if (!Number.isInteger(sequencialIrp) || sequencialIrp <= 0) return null;
  if (!Number.isInteger(anoIrp) || anoIrp < 2000 || anoIrp > 2100) return null;
  return { uasgGerenciadora, sequencialIrp, anoIrp };
}

export function buildParticipacaoResumo(
  irp: IrpResumo,
  manifestacoes: IrpManifestacao[],
  totalRegistros: number,
  options: { origem: 'ifrn' | 'acompanhada'; acompanhada: boolean },
): IrpParticipacaoResumo {
  const itens = new Set<number>();
  let aceitas = 0;
  let emAnalise = 0;
  let recusadas = 0;
  let quantidadeTotal = 0;
  let ultimaAvaliacao: string | null = null;
  let ultimoRegistro: string | null = null;

  for (const item of manifestacoes) {
    if (item.numeroItem !== null) itens.add(item.numeroItem);
    const tone = getManifestacaoTone(item.situacao);
    if (tone === 'accepted') aceitas += 1;
    else if (tone === 'pending') emAnalise += 1;
    else if (tone === 'rejected') recusadas += 1;
    if (item.quantidadeTotal !== null) quantidadeTotal += item.quantidadeTotal;
    if (item.dataAvaliacao && (!ultimaAvaliacao || item.dataAvaliacao > ultimaAvaliacao)) {
      ultimaAvaliacao = item.dataAvaliacao;
    }
    if (item.dataHoraRegistro && (!ultimoRegistro || item.dataHoraRegistro > ultimoRegistro)) {
      ultimoRegistro = item.dataHoraRegistro;
    }
  }

  return {
    irp,
    origem: options.origem,
    acompanhada: options.acompanhada,
    totalManifestacoes: Math.max(totalRegistros, manifestacoes.length),
    itensManifestados: itens.size,
    aceitas,
    emAnalise,
    recusadas,
    quantidadeTotal,
    ultimaAvaliacao,
    ultimoRegistro,
  };
}

/** Abertas ou com manifestação em análise primeiro; depois, abertura mais recente. */
export function sortParticipacoes(participacoes: IrpParticipacaoResumo[]): IrpParticipacaoResumo[] {
  const ativa = (row: IrpParticipacaoResumo) => (getIrpSituacaoTone(row.irp.situacao) === 'open' || row.emAnalise > 0 ? 1 : 0);
  return [...participacoes].sort((a, b) =>
    ativa(b) - ativa(a)
    || (b.irp.dataAbertura ?? '').localeCompare(a.irp.dataAbertura ?? '')
    || b.irp.anoIrp - a.irp.anoIrp
    || b.irp.sequencialIrp - a.irp.sequencialIrp);
}

/**
 * Junta as participacoes gravadas pela varredura diaria com as consultadas na hora
 * (IRPs do IFRN e acompanhadas). Quando a mesma IRP esta nas duas, vale a consulta na
 * hora, a menos que ela tenha voltado sem manifestacoes (falha da API na IRP acompanhada).
 */
export function mesclarParticipacoes(
  gravadas: IrpParticipacaoResumo[],
  aoVivo: IrpParticipacaoResumo[],
  acompanhadas: ReadonlySet<string>,
): IrpParticipacaoResumo[] {
  const porIrp = new Map(gravadas.map((row) => [row.irp.key, row]));
  for (const row of aoVivo) {
    if (row.totalManifestacoes > 0 || !porIrp.has(row.irp.key)) porIrp.set(row.irp.key, row);
  }
  return sortParticipacoes(Array.from(porIrp.values(), (row) => ({ ...row, acompanhada: acompanhadas.has(row.irp.key) })));
}

export function resumirManifestacoes(manifestacoes: IrpManifestacao[]): IrpManifestacoesResumo {
  const uasgs = new Set<string>();
  let aceitas = 0;
  let emAnalise = 0;
  let recusadas = 0;
  let quantidadeTotal = 0;

  for (const item of manifestacoes) {
    if (item.uasgParticipante) uasgs.add(item.uasgParticipante);
    const tone = getManifestacaoTone(item.situacao);
    if (tone === 'accepted') aceitas += 1;
    else if (tone === 'pending') emAnalise += 1;
    else if (tone === 'rejected') recusadas += 1;
    if (item.quantidadeTotal !== null) quantidadeTotal += item.quantidadeTotal;
  }

  return {
    total: manifestacoes.length,
    aceitas,
    emAnalise,
    recusadas,
    quantidadeTotal,
    uasgsUnicas: uasgs.size,
  };
}
