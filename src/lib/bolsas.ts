// Regras puras do módulo Bolsas (pagamento de bolsas de ensino, pesquisa e extensão).
// O banco é a fonte de verdade das transições (funções bolsa_*); aqui ficam os cálculos que a tela
// mostra: prévia das parcelas, resumo do orçamento, alertas, máscara de CPF e agrupamento de lotes.

export type BolsaTipo = 'ensino' | 'pesquisa' | 'extensao';
export type BolsaProjetoSituacao = 'ativo' | 'encerrado' | 'cancelado';
export type BolsaParcelaSituacao = 'prevista' | 'liberada' | 'em_processo' | 'paga' | 'cancelada';
export type BolsaCompetenciaSituacao = 'aberta' | 'enviada' | 'com_pendencia' | 'aprovada' | 'cancelada';
export type BolsaDocumentoAvaliacao = 'pendente_envio' | 'enviado' | 'aprovado' | 'rejeitado';
export type BolsaLoteSituacao = 'aberto' | 'enviado_cofin' | 'pago' | 'cancelado';

export type BolsaProjeto = {
  id: string;
  org_id: string;
  campus_uasg: string;
  titulo: string;
  tipo: BolsaTipo;
  edital: string;
  processo_suap: string;
  empenho: string;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  orientador_user_id: string | null;
  orientador_nome: string;
  orientador_matricula: string;
  orientador_email: string;
  orcamento_total: number;
  situacao: BolsaProjetoSituacao;
  observacoes: string;
  created_at: string;
  updated_at: string;
};

export type BolsaDocumentoModelo = {
  id: string;
  projeto_id: string;
  titulo: string;
  instrucoes: string;
  obrigatorio: boolean;
  anexar_no_suap: boolean;
  suap_tipo_documento: string;
  ordem: number;
};

export type BolsaBolsista = {
  id: string;
  projeto_id: string;
  nome: string;
  matricula: string;
  cpf: string;
  email: string;
  recebe_bolsa: boolean;
  valor_mensal: number;
  numero_parcelas: number;
  /** Parcela do projeto em que o bolsista começa a receber (1 = primeira parcela). */
  primeira_parcela: number;
  banco: string;
  agencia: string;
  conta: string;
  chave_pix: string;
  situacao: 'ativo' | 'desligado' | 'substituido';
  desligado_em: string | null;
};

/** O que o orientador enxerga dos bolsistas (sem CPF nem dados bancários). */
export type BolsaBolsistaResumo = Pick<
  BolsaBolsista,
  'id' | 'nome' | 'matricula' | 'recebe_bolsa' | 'valor_mensal' | 'numero_parcelas' | 'situacao'
>;

export type BolsaParcela = {
  id: string;
  bolsista_id: string;
  projeto_id: string;
  /** Número da parcela no projeto (1ª, 2ª...). */
  numero: number;
  valor: number;
  situacao: BolsaParcelaSituacao;
  competencia_id: string | null;
  lote_id: string | null;
  ob_numero: string;
  pago_em: string | null;
};

/** Parcela do projeto: o orientador envia os documentos dela e a coordenação aprova. */
export type BolsaCompetencia = {
  id: string;
  projeto_id: string;
  numero: number;
  prazo: string | null;
  situacao: BolsaCompetenciaSituacao;
  enviado_em: string | null;
  avaliado_em: string | null;
  observacao: string;
};

export type BolsaCompetenciaDocumento = {
  id: string;
  competencia_id: string;
  projeto_id: string;
  titulo: string;
  instrucoes: string;
  obrigatorio: boolean;
  anexar_no_suap: boolean;
  ordem: number;
  storage_path: string | null;
  nome_arquivo: string;
  tamanho_bytes: number | null;
  enviado_em: string | null;
  avaliacao: BolsaDocumentoAvaliacao;
  nota: string;
  anexado_suap_em: string | null;
  apagar_em: string | null;
  apagado_em: string | null;
};

export type BolsaLote = {
  id: string;
  empenho: string;
  processo_suap: string;
  total: number;
  situacao: BolsaLoteSituacao;
  despachos_gerados_em: string | null;
  lista_gerada_em: string | null;
  enviado_cofin_em: string | null;
  ob_numero: string;
  pago_em: string | null;
  created_at: string;
};

export const BOLSA_TIPO_LABEL: Record<BolsaTipo, string> = {
  ensino: 'Ensino',
  pesquisa: 'Pesquisa',
  extensao: 'Extensão',
};

/** Setor que recebe o despacho do orientador, por tipo de bolsa. */
export const BOLSA_COORDENACAO_LABEL: Record<BolsaTipo, string> = {
  ensino: 'Coordenação de Ensino',
  pesquisa: 'Coordenação de Pesquisa',
  extensao: 'Coordenação de Extensão',
};

export const BOLSA_PARCELA_SITUACAO_LABEL: Record<BolsaParcelaSituacao, string> = {
  prevista: 'Prevista',
  liberada: 'Liberada',
  em_processo: 'Em pagamento',
  paga: 'Paga',
  cancelada: 'Cancelada',
};

export const BOLSA_COMPETENCIA_SITUACAO_LABEL: Record<BolsaCompetenciaSituacao, string> = {
  aberta: 'Aguardando documentos',
  enviada: 'Para avaliar',
  com_pendencia: 'Com pendência',
  aprovada: 'Aprovada',
  cancelada: 'Cancelada',
};

export const BOLSA_DOCUMENTO_AVALIACAO_LABEL: Record<BolsaDocumentoAvaliacao, string> = {
  pendente_envio: 'Falta enviar',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  rejeitado: 'Devolvido',
};

export const BOLSA_LOTE_SITUACAO_LABEL: Record<BolsaLoteSituacao, string> = {
  aberto: 'Em montagem',
  enviado_cofin: 'Na COFIN',
  pago: 'Pago',
  cancelado: 'Cancelado',
};

/**
 * Prazo de guarda dos PDFs anexados pelo orientador. Decisão ainda em aberto: o mesmo valor está
 * em public.bolsa_calcular_apagar_em (migration 20261215120000); mude os dois juntos.
 */
export const BOLSA_GUARDA_PDF = {
  diasAposAnexarNoSuap: 30,
  diasSemAnexarNoSuap: 90,
} as const;

/** Lote espera a OB por até este número de dias antes de virar alerta. */
export const BOLSA_LOTE_DIAS_ALERTA_OB = 30;

/** Tamanho máximo do PDF (o bucket recusa acima disso). */
export const BOLSA_PDF_MAX_BYTES = 10 * 1024 * 1024;

/** "3ª parcela" (longo) ou "3ª" (curto). */
export function parcelaLabel(numero: number | null | undefined, formato: 'curto' | 'longo' = 'longo') {
  if (!numero || numero < 1) return '';
  return formato === 'curto' ? `${numero}ª` : `${numero}ª parcela`;
}

/** "Lote de 15/12/2026": o lote não tem mês, só a data em que foi montado. */
export function loteLabel(lote: Pick<BolsaLote, 'created_at'>) {
  const data = lote.created_at ? new Date(lote.created_at) : null;
  return data && !Number.isNaN(data.getTime()) ? `Lote de ${data.toLocaleDateString('pt-BR')}` : 'Lote';
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatarMoeda(valor: number | null | undefined) {
  return moeda.format(Number(valor) || 0);
}

export function arredondarCentavos(valor: number) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

export function somenteDigitos(valor: string | null | undefined) {
  return (valor || '').replace(/\D/g, '');
}

export function formatarCpf(cpf: string | null | undefined) {
  const digitos = somenteDigitos(cpf);
  if (digitos.length !== 11) return cpf || '';
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

/** CPF mascarado para listas: ***.456.789-** */
export function mascararCpf(cpf: string | null | undefined) {
  const digitos = somenteDigitos(cpf);
  if (digitos.length !== 11) return digitos ? '***' : '';
  return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`;
}

export function cpfValido(cpf: string | null | undefined) {
  const digitos = somenteDigitos(cpf);
  if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false;
  const digito = (base: string, pesoInicial: number) => {
    const soma = base.split('').reduce((total, numero, indice) => total + Number(numero) * (pesoInicial - indice), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(digitos.slice(0, 9), 10) === Number(digitos[9]) && digito(digitos.slice(0, 10), 11) === Number(digitos[10]);
}

export type ParcelaPlanejada = { numero: number; valor: number };

/**
 * Prévia das parcelas de um bolsista, no mesmo critério de public.bolsa_gerar_parcelas:
 * números seguidos a partir da primeira parcela, pulando os que o bolsista já usou
 * (liberadas, em processo, pagas ou canceladas).
 */
export function planejarParcelas(
  bolsista: Pick<BolsaBolsista, 'recebe_bolsa' | 'situacao' | 'valor_mensal' | 'numero_parcelas' | 'primeira_parcela'>,
  existentes: Array<Pick<BolsaParcela, 'numero' | 'situacao'>> = [],
): ParcelaPlanejada[] {
  const mantidas = existentes.filter((parcela) => parcela.situacao !== 'prevista');
  if (!bolsista.recebe_bolsa || bolsista.situacao !== 'ativo') return [];
  const usados = new Set(mantidas.map((parcela) => parcela.numero));
  const ocupadas = mantidas.filter((parcela) => parcela.situacao !== 'cancelada').length;
  const faltam = Math.max(0, bolsista.numero_parcelas - ocupadas);
  const primeira = Math.max(1, Math.floor(Number(bolsista.primeira_parcela) || 1));
  const planejadas: ParcelaPlanejada[] = [];
  for (let numero = primeira; planejadas.length < faltam && numero < primeira + 240; numero++) {
    if (usados.has(numero)) continue;
    planejadas.push({ numero, valor: arredondarCentavos(bolsista.valor_mensal) });
  }
  return planejadas;
}

export type ResumoOrcamento = {
  orcamento: number;
  previsto: number;
  liberado: number;
  emPagamento: number;
  pago: number;
  aPagar: number;
  saldoLivre: number;
  percentualPago: number;
};

/**
 * Orçamento do projeto. Previsto = toda parcela não cancelada; a pagar = previsto − pago;
 * saldo livre = orçamento − previsto (parcela cancelada devolve o valor ao saldo).
 */
export function resumirOrcamento(orcamentoTotal: number, parcelas: Array<Pick<BolsaParcela, 'valor' | 'situacao'>>): ResumoOrcamento {
  const soma = (situacoes: BolsaParcelaSituacao[]) =>
    arredondarCentavos(parcelas.filter((parcela) => situacoes.includes(parcela.situacao)).reduce((total, parcela) => total + Number(parcela.valor), 0));
  const orcamento = arredondarCentavos(orcamentoTotal);
  const previsto = soma(['prevista', 'liberada', 'em_processo', 'paga']);
  const pago = soma(['paga']);
  return {
    orcamento,
    previsto,
    liberado: soma(['liberada']),
    emPagamento: soma(['em_processo']),
    pago,
    aPagar: arredondarCentavos(previsto - pago),
    saldoLivre: arredondarCentavos(orcamento - previsto),
    percentualPago: orcamento > 0 ? Math.round((pago / orcamento) * 1000) / 10 : 0,
  };
}

/**
 * Quanto as parcelas do projeto passariam do orçamento depois de refazer as previstas de um bolsista
 * (0 quando cabem). Mesmo critério de public.bolsa_gerar_parcelas: as previstas do bolsista saem e
 * entram as planejadas; canceladas não contam.
 */
export function excessoDoOrcamento(
  orcamentoTotal: number,
  parcelasDoProjeto: Array<Pick<BolsaParcela, 'valor' | 'situacao' | 'bolsista_id'>>,
  planejadas: Array<Pick<ParcelaPlanejada, 'valor'>>,
  bolsistaId?: string | null,
): number {
  const mantidas = parcelasDoProjeto.filter(
    (parcela) => parcela.situacao !== 'cancelada' && !(bolsistaId && parcela.bolsista_id === bolsistaId && parcela.situacao === 'prevista'),
  );
  const total = [...mantidas, ...planejadas].reduce((soma, parcela) => soma + Number(parcela.valor), 0);
  return Math.max(0, arredondarCentavos(total - arredondarCentavos(orcamentoTotal)));
}

export type GrupoDeParcela = {
  numero: number;
  /** Pedido de documentos desta parcela (null se a coordenação ainda não abriu). */
  competencia: BolsaCompetencia | null;
  parcelas: BolsaParcela[];
  /** Soma das parcelas não canceladas. */
  total: number;
};

/** Junta, por número, os documentos da parcela e os pagamentos dos bolsistas (uma linha por parcela do projeto). */
export function agruparParcelasDoProjeto(parcelas: BolsaParcela[], competencias: BolsaCompetencia[]): GrupoDeParcela[] {
  const grupos = new Map<number, GrupoDeParcela>();
  const grupo = (numero: number) => {
    const existente = grupos.get(numero);
    if (existente) return existente;
    const novo: GrupoDeParcela = { numero, competencia: null, parcelas: [], total: 0 };
    grupos.set(numero, novo);
    return novo;
  };
  for (const competencia of competencias) grupo(competencia.numero).competencia = competencia;
  for (const parcela of parcelas) {
    const alvo = grupo(parcela.numero);
    alvo.parcelas.push(parcela);
    if (parcela.situacao !== 'cancelada') alvo.total = arredondarCentavos(alvo.total + Number(parcela.valor));
  }
  return Array.from(grupos.values()).sort((a, b) => a.numero - b.numero);
}

export type BolsaAlerta = {
  tipo: 'documentos_atrasados' | 'lote_sem_ob';
  mensagem: string;
  referenciaId: string;
};

function diasEntre(inicio: Date, fim: Date) {
  return Math.floor((fim.getTime() - inicio.getTime()) / 86_400_000);
}

function dataLocal(iso: string) {
  // Datas sem hora ('2026-12-10') valem o dia inteiro no fuso do usuário.
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T23:59:59`) : new Date(iso);
}

export function alertasDoProjeto(
  projeto: Pick<BolsaProjeto, 'id' | 'titulo' | 'orcamento_total'>,
  parcelas: Array<Pick<BolsaParcela, 'valor' | 'situacao'>>,
  competencias: Array<Pick<BolsaCompetencia, 'id' | 'numero' | 'prazo' | 'situacao'>>,
  hoje: Date = new Date(),
): BolsaAlerta[] {
  const alertas: BolsaAlerta[] = [];
  for (const competencia of competencias) {
    if (!competencia.prazo || !['aberta', 'com_pendencia'].includes(competencia.situacao)) continue;
    if (dataLocal(competencia.prazo) < hoje) {
      alertas.push({
        tipo: 'documentos_atrasados',
        mensagem: `Os documentos da ${parcelaLabel(competencia.numero)} passaram do prazo.`,
        referenciaId: competencia.id,
      });
    }
  }
  return alertas;
}

export function alertaLoteSemOb(lote: Pick<BolsaLote, 'id' | 'situacao' | 'enviado_cofin_em' | 'empenho'>, hoje: Date = new Date()): BolsaAlerta | null {
  if (lote.situacao !== 'enviado_cofin' || !lote.enviado_cofin_em) return null;
  const dias = diasEntre(new Date(lote.enviado_cofin_em), hoje);
  if (dias <= BOLSA_LOTE_DIAS_ALERTA_OB) return null;
  return {
    tipo: 'lote_sem_ob',
    mensagem: `O lote do empenho ${lote.empenho || 'sem empenho'} está na COFIN há ${dias} dias sem OB.`,
    referenciaId: lote.id,
  };
}

/** Data em que o PDF será apagado, no mesmo critério de public.bolsa_calcular_apagar_em. */
export function calcularApagarEm(enviadoEm: string | null, anexadoSuapEm: string | null): Date | null {
  const somarDias = (iso: string, dias: number) => new Date(new Date(iso).getTime() + dias * 86_400_000);
  if (anexadoSuapEm) return somarDias(anexadoSuapEm, BOLSA_GUARDA_PDF.diasAposAnexarNoSuap);
  if (enviadoEm) return somarDias(enviadoEm, BOLSA_GUARDA_PDF.diasSemAnexarNoSuap);
  return null;
}

/** Caminho no bucket bolsas-docs: {org}/{campus}/{projeto}/{competência}/{documento}-{carimbo}.pdf */
export function bolsaDocumentoStoragePath(
  documento: Pick<BolsaCompetenciaDocumento, 'id' | 'competencia_id' | 'projeto_id'>,
  projeto: Pick<BolsaProjeto, 'org_id' | 'campus_uasg'>,
  agora: Date = new Date(),
) {
  return `${projeto.org_id}/${projeto.campus_uasg}/${documento.projeto_id}/${documento.competencia_id}/${documento.id}-${agora.getTime()}.pdf`;
}

export type ParcelaParaLote = Pick<BolsaParcela, 'id' | 'valor' | 'situacao' | 'lote_id'> & {
  empenho: string;
};

export type GrupoDeLote = {
  chave: string;
  empenho: string;
  parcelaIds: string[];
  total: number;
};

/**
 * Regra de agrupamento dos lotes: um lote por empenho, com parcelas de qualquer número, que é o que
 * o banco aceita em public.bolsa_criar_lote. Para agrupar de outro jeito, mude esta chave e a
 * checagem da função no banco.
 */
export function chaveDeLote(parcela: Pick<ParcelaParaLote, 'empenho'>) {
  return parcela.empenho.trim().toUpperCase();
}

export function agruparParcelasEmLotes(parcelas: ParcelaParaLote[]): GrupoDeLote[] {
  const grupos = new Map<string, GrupoDeLote>();
  for (const parcela of parcelas) {
    if (parcela.situacao !== 'liberada' || parcela.lote_id) continue;
    const chave = chaveDeLote(parcela);
    const grupo = grupos.get(chave) ?? { chave, empenho: parcela.empenho.trim(), parcelaIds: [], total: 0 };
    grupo.parcelaIds.push(parcela.id);
    grupo.total = arredondarCentavos(grupo.total + Number(parcela.valor));
    grupos.set(chave, grupo);
  }
  return Array.from(grupos.values()).sort((a, b) => a.chave.localeCompare(b.chave));
}
