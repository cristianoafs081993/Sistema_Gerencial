/**
 * Módulo Projetos: tipos e cálculos puros (sem acesso ao banco).
 * Usado pelas telas /projetos e /projetos/:codigo.
 */

export type ProjetoPrograma = {
  id: string;
  codigo: string;
  nome: string;
  descricao: string | null;
  inicio: string;
  fim: string;
  doa_percentual: number;
  fundacao: string | null;
};

export type Projeto = {
  id: string;
  programa_id: string;
  codigo: string;
  nome: string;
  descricao: string | null;
  responsavel: string | null;
  valor_doa: number;
  unidades_previstas: number | null;
  ordem: number;
};

export type ProjetoMeta = {
  id: string;
  projeto_id: string;
  codigo: string;
  titulo: string;
  produto: string | null;
  resultado_esperado: string | null;
  inicio_previsto: string;
  fim_previsto: string;
  valor_previsto: number;
  suspensa: boolean;
  observacao: string | null;
  ordem: number;
};

export type ProjetoEntrega = {
  id: string;
  meta_id: string;
  letra: string;
  descricao: string;
  concluida: boolean;
  concluida_em: string | null;
  responsavel: string | null;
  evidencia_url: string | null;
  evidencia_descricao: string | null;
  ordem: number;
};

export type ProjetoOrcamentoItem = {
  id: string;
  projeto_id: string;
  natureza: string;
  item: string;
  quantidade: number | null;
  periodo: string | null;
  valor_unitario: number | null;
  valor_previsto: number;
  ordem: number;
};

export type ProjetoLancamento = {
  id: string;
  projeto_id: string;
  orcamento_item_id: string | null;
  meta_id: string | null;
  data: string;
  descricao: string;
  valor: number;
  favorecido: string | null;
  documento: string | null;
  evidencia_url: string | null;
  created_at: string;
};

export type ProjetoParcela = {
  id: string;
  programa_id: string;
  numero: number;
  previsao: string;
  previsao_rotulo: string | null;
  valor_previsto: number;
  recebida_em: string | null;
  valor_recebido: number | null;
  documento: string | null;
};

export type ProjetoIndicador = {
  id: string;
  programa_id: string;
  projeto_id: string | null;
  codigo: string;
  nome: string;
  unidade: string;
  forma_afericao: string | null;
  metas: string[];
  valor_meta: number | null;
  valor_atual: number | null;
  observacao: string | null;
  ordem: number;
};

export type UnidadeStatus = 'nao_iniciada' | 'diagnostico' | 'instalacao' | 'testes' | 'implantada';

export type ProjetoUnidade = {
  id: string;
  projeto_id: string;
  nome: string;
  campus_uasg: string | null;
  responsavel_local: string | null;
  status: UnidadeStatus;
  ac_previstos: number;
  ac_automatizados: number;
  iluminacao_prevista: number;
  iluminacao_automatizada: number;
  eletricista_contratado: boolean;
  observacao: string | null;
};

export const UNIDADE_STATUS_ORDER: UnidadeStatus[] = ['nao_iniciada', 'diagnostico', 'instalacao', 'testes', 'implantada'];

export const UNIDADE_STATUS_LABELS: Record<UnidadeStatus, string> = {
  nao_iniciada: 'Não iniciada',
  diagnostico: 'Diagnóstico',
  instalacao: 'Instalação',
  testes: 'Testes',
  implantada: 'Implantada',
};

export type MetaSituacao = 'prevista' | 'em_andamento' | 'atrasada' | 'concluida' | 'suspensa';

export const META_SITUACAO_LABELS: Record<MetaSituacao, string> = {
  prevista: 'Prevista',
  em_andamento: 'Em andamento',
  atrasada: 'Atrasada',
  concluida: 'Concluída',
  suspensa: 'Suspensa',
};

export type Semaforo = 'verde' | 'amarelo' | 'vermelho' | 'neutro';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Converte 'YYYY-MM-DD' em Date local (meia-noite), sem deslocamento de fuso. */
export function parseIsoDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/** % do período já decorrido (0 antes do início, 100 depois do fim). */
export function percentualTempo(inicio: string, fim: string, hoje: Date = new Date()): number {
  const start = parseIsoDate(inicio).getTime();
  const end = parseIsoDate(fim).getTime() + DAY_MS; // fim inclusivo
  const now = startOfDay(hoje).getTime();
  if (end <= start) return 0;
  return clampPercent(((now - start) / (end - start)) * 100);
}

export function percentualEntregas(entregas: Pick<ProjetoEntrega, 'concluida'>[]): number {
  if (entregas.length === 0) return 0;
  return (entregas.filter((entrega) => entrega.concluida).length / entregas.length) * 100;
}

export function situacaoMeta(
  meta: Pick<ProjetoMeta, 'inicio_previsto' | 'fim_previsto' | 'suspensa'>,
  entregas: Pick<ProjetoEntrega, 'concluida'>[],
  hoje: Date = new Date(),
): MetaSituacao {
  if (meta.suspensa) return 'suspensa';
  const total = entregas.length;
  const feitas = entregas.filter((entrega) => entrega.concluida).length;
  if (total > 0 && feitas === total) return 'concluida';
  const today = startOfDay(hoje).getTime();
  if (today > parseIsoDate(meta.fim_previsto).getTime()) return 'atrasada';
  if (today >= parseIsoDate(meta.inicio_previsto).getTime() || feitas > 0) return 'em_andamento';
  return 'prevista';
}

/** Dias até o fim previsto (negativo se já passou). */
export function diasParaFim(fim: string, hoje: Date = new Date()): number {
  return Math.round((parseIsoDate(fim).getTime() - startOfDay(hoje).getTime()) / DAY_MS);
}

export type ResumoAndamento = {
  fisico: number;
  financeiro: number;
  tempo: number;
  metasAtrasadas: number;
  entregasFeitas: number;
  entregasTotal: number;
  orcado: number;
  executado: number;
};

/**
 * Semáforo do eixo:
 * - vermelho: há meta atrasada, ou o físico está mais de 25 p.p. atrás do tempo;
 * - amarelo: físico mais de 10 p.p. atrás do tempo, ou gasto mais de 20 p.p. à frente da entrega;
 * - neutro: o período ainda não começou e nada foi feito nem gasto;
 * - verde: o resto.
 */
export function semaforo(resumo: Pick<ResumoAndamento, 'fisico' | 'financeiro' | 'tempo' | 'metasAtrasadas'>): Semaforo {
  const { fisico, financeiro, tempo, metasAtrasadas } = resumo;
  if (metasAtrasadas > 0 || tempo - fisico > 25) return 'vermelho';
  if (tempo - fisico > 10 || financeiro - fisico > 20) return 'amarelo';
  if (tempo === 0 && fisico === 0 && financeiro === 0) return 'neutro';
  return 'verde';
}

export function motivoSemaforo(resumo: Pick<ResumoAndamento, 'fisico' | 'financeiro' | 'tempo' | 'metasAtrasadas'>): string {
  const { fisico, financeiro, tempo, metasAtrasadas } = resumo;
  if (metasAtrasadas > 0) return metasAtrasadas === 1 ? '1 meta atrasada' : `${metasAtrasadas} metas atrasadas`;
  if (tempo - fisico > 10) return 'Entregas atrás do cronograma';
  if (financeiro - fisico > 20) return 'Gasto à frente das entregas';
  if (tempo === 0 && fisico === 0 && financeiro === 0) return 'Ainda não começou';
  return 'Dentro do previsto';
}

export const SEMAFORO_LABELS: Record<Semaforo, string> = {
  verde: 'No ritmo',
  amarelo: 'Atenção',
  vermelho: 'Crítico',
  neutro: 'Não iniciado',
};

export function resumirProjeto(params: {
  metas: ProjetoMeta[];
  entregas: ProjetoEntrega[];
  orcamento: ProjetoOrcamentoItem[];
  lancamentos: ProjetoLancamento[];
  hoje?: Date;
}): ResumoAndamento {
  const { metas, entregas, orcamento, lancamentos, hoje = new Date() } = params;
  const metaIds = new Set(metas.map((meta) => meta.id));
  const entregasDoProjeto = entregas.filter((entrega) => metaIds.has(entrega.meta_id));
  const orcado = orcamento.reduce((sum, item) => sum + Number(item.valor_previsto), 0);
  const executado = lancamentos.reduce((sum, lanc) => sum + Number(lanc.valor), 0);

  const inicio = metas.reduce<string | null>((min, meta) => (!min || meta.inicio_previsto < min ? meta.inicio_previsto : min), null);
  const fim = metas.reduce<string | null>((max, meta) => (!max || meta.fim_previsto > max ? meta.fim_previsto : max), null);

  const metasAtrasadas = metas.filter(
    (meta) => situacaoMeta(meta, entregasDoProjeto.filter((entrega) => entrega.meta_id === meta.id), hoje) === 'atrasada',
  ).length;

  return {
    fisico: percentualEntregas(entregasDoProjeto),
    financeiro: orcado > 0 ? clampPercent((executado / orcado) * 100) : 0,
    tempo: inicio && fim ? percentualTempo(inicio, fim, hoje) : 0,
    metasAtrasadas,
    entregasFeitas: entregasDoProjeto.filter((entrega) => entrega.concluida).length,
    entregasTotal: entregasDoProjeto.length,
    orcado,
    executado,
  };
}

export type LinhaNatureza = { natureza: string; previsto: number; executado: number; saldo: number };

/** Previsto × executado × saldo por natureza de despesa. Gasto sem item vai para "Sem rubrica". */
export function execucaoPorNatureza(orcamento: ProjetoOrcamentoItem[], lancamentos: ProjetoLancamento[]): LinhaNatureza[] {
  const naturezaPorItem = new Map(orcamento.map((item) => [item.id, item.natureza]));
  const linhas = new Map<string, LinhaNatureza>();
  const ordem: string[] = [];
  const get = (natureza: string) => {
    let linha = linhas.get(natureza);
    if (!linha) {
      linha = { natureza, previsto: 0, executado: 0, saldo: 0 };
      linhas.set(natureza, linha);
      ordem.push(natureza);
    }
    return linha;
  };
  orcamento.forEach((item) => {
    get(item.natureza).previsto += Number(item.valor_previsto);
  });
  lancamentos.forEach((lanc) => {
    const natureza = (lanc.orcamento_item_id && naturezaPorItem.get(lanc.orcamento_item_id)) || 'Sem rubrica';
    get(natureza).executado += Number(lanc.valor);
  });
  return ordem.map((natureza) => {
    const linha = linhas.get(natureza)!;
    return { ...linha, saldo: linha.previsto - linha.executado };
  });
}

export function executadoPorItem(lancamentos: ProjetoLancamento[]): Map<string, number> {
  const map = new Map<string, number>();
  lancamentos.forEach((lanc) => {
    if (!lanc.orcamento_item_id) return;
    map.set(lanc.orcamento_item_id, (map.get(lanc.orcamento_item_id) ?? 0) + Number(lanc.valor));
  });
  return map;
}

export type MesCronograma = { inicio: Date; rotulo: string; indice: number };

/** Meses do programa (M1, M2, ...), começando no mês do início. */
export function mesesDoPrograma(inicio: string, fim: string): MesCronograma[] {
  const start = parseIsoDate(inicio);
  const end = parseIsoDate(fim);
  const meses: MesCronograma[] = [];
  let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  let indice = 0;
  while (cursor <= end) {
    meses.push({
      inicio: cursor,
      rotulo: cursor.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      indice,
    });
    indice += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }
  return meses;
}

/** Posição (0–100%) de uma data dentro do intervalo do cronograma. */
export function posicaoNoCronograma(data: string | Date, inicio: string, fim: string): number {
  const start = new Date(parseIsoDate(inicio).getFullYear(), parseIsoDate(inicio).getMonth(), 1).getTime();
  const endDate = parseIsoDate(fim);
  const end = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 1).getTime();
  const value = typeof data === 'string' ? parseIsoDate(data).getTime() : startOfDay(data).getTime();
  return clampPercent(((value - start) / (end - start)) * 100);
}

export function resumirUnidades(unidades: ProjetoUnidade[], previstas: number | null) {
  const implantadas = unidades.filter((unidade) => unidade.status === 'implantada').length;
  const sum = (key: 'ac_previstos' | 'ac_automatizados' | 'iluminacao_prevista' | 'iluminacao_automatizada') =>
    unidades.reduce((total, unidade) => total + Number(unidade[key] ?? 0), 0);
  return {
    cadastradas: unidades.length,
    previstas: previstas ?? unidades.length,
    implantadas,
    acPrevistos: sum('ac_previstos'),
    acAutomatizados: sum('ac_automatizados'),
    iluminacaoPrevista: sum('iluminacao_prevista'),
    iluminacaoAutomatizada: sum('iluminacao_automatizada'),
    comEletricista: unidades.filter((unidade) => unidade.eletricista_contratado).length,
  };
}

export function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

export function formatDateBR(value: string | null | undefined) {
  if (!value) return '—';
  return parseIsoDate(value).toLocaleDateString('pt-BR');
}

export function formatMesAno(value: string) {
  return parseIsoDate(value).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').replace(' de ', '/');
}

/** Valor em reais curto para cards no celular: "R$ 764,3 mil", "R$ 1,2 mi". */
export function formatBRLCurto(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `R$ ${(value / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatBRL(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Aceita "1.234,56", "1234,56" ou "1234.56". Retorna NaN se inválido. */
export function parseValorBR(input: string): number {
  const raw = input.replace(/[R$\s]/g, '');
  if (!raw) return Number.NaN;
  // "2.000" e "1.234.567" sem vírgula: pontos são separador de milhar.
  const soMilhar = /^-?\d{1,3}(\.\d{3})+$/.test(raw);
  const normalized = raw.includes(',') || soMilhar ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}
