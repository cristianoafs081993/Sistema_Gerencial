/**
 * Questionário de diagnóstico da implantação do SIAGES nos campi.
 *
 * Aplicado antes das capacitações: mede quais tarefas mais pesam para cada público
 * (e qual funcionalidade do SIAGES ataca cada uma), quais tarefas repetitivas no SUAP
 * e no SIAFI viram comandos da paleta da extensão (Ctrl+K) e como cada servidor prefere aprender.
 *
 * Os ids abaixo são gravados no banco (`diagnostico_implantacao_respostas`): não renomeie
 * um id existente; para mudar o texto, altere só o `label`.
 */
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';

export type Opcao = { id: string; label: string };
export type TarefaDor = { id: string; label: string; funcionalidade: string };
export type TarefaPaleta = { id: string; label: string; comando: string };

export const SETORES: Opcao[] = [
  { id: 'direcao', label: 'Direção-geral ou de administração' },
  { id: 'orcamento', label: 'Orçamento e finanças' },
  { id: 'compras', label: 'Compras e licitações' },
  { id: 'contratos', label: 'Contratos (gestão)' },
  { id: 'fiscal', label: 'Fiscal de contrato' },
  { id: 'almoxarifado', label: 'Almoxarifado ou patrimônio' },
  { id: 'refeitorio', label: 'Refeitório ou assistência estudantil' },
  { id: 'academico', label: 'Coordenação acadêmica ou de curso' },
  { id: 'outro', label: 'Outro setor administrativo' },
];

/** Tarefas do dia a dia e a funcionalidade do SIAGES que resolve cada uma. */
export const TAREFAS_DOR: TarefaDor[] = [
  { id: 'saldo', label: 'Saber quanto crédito o campus ainda tem', funcionalidade: 'Dashboard, Crédito disponível' },
  { id: 'descentralizacoes', label: 'Acompanhar descentralizações recebidas e devolvidas', funcionalidade: 'Descentralizações' },
  { id: 'empenhos', label: 'Acompanhar empenhos e restos a pagar', funcionalidade: 'Empenhos' },
  { id: 'planejamento', label: 'Comparar o planejado com o executado', funcionalidade: 'Planejamento' },
  { id: 'contratos', label: 'Acompanhar vigência, saldo e faturas dos contratos', funcionalidade: 'Contratos' },
  { id: 'fiscalizacao', label: 'Reunir documentação de fiscalização e de terceirizados', funcionalidade: 'Documentação IMR, Cadastro de Terceirizados' },
  { id: 'pesquisa_precos', label: 'Fazer pesquisa de preços', funcionalidade: 'Pesquisa de Preços' },
  { id: 'atas', label: 'Consultar atas de registro de preços e seus saldos', funcionalidade: 'Atas e ARP, Pregões por UASG' },
  { id: 'artefatos', label: 'Elaborar DFD, ETP e Termo de Referência', funcionalidade: 'Artefatos de Licitação, Gerador de Documentos' },
  { id: 'liquidacao', label: 'Liquidar e pagar no SIAFI (documentos hábeis)', funcionalidade: 'Liquidações, Financeiro' },
  { id: 'pfs', label: 'Solicitar e conciliar programação financeira (PF)', funcionalidade: 'Rastreabilidade e Conciliação de PFs' },
  { id: 'retencoes', label: 'Conferir retenções e EFD-Reinf', funcionalidade: 'Retenções EFD-Reinf, Lista de Credores' },
  { id: 'requisicoes', label: 'Fazer ou acompanhar requisições de compra', funcionalidade: 'Requisição de Compra, Almoxarifado' },
  { id: 'energia', label: 'Acompanhar consumo e contas de energia', funcionalidade: 'Energia' },
  { id: 'normas', label: 'Encontrar normas e orientações jurídicas', funcionalidade: 'Consultor Jurídico' },
  { id: 'relatorios', label: 'Montar relatórios e planilhas para a direção', funcionalidade: 'Dashboard e exportações' },
];

export const ESCALA_DOR = ['Não faço', 'Leve', 'Média', 'Pesada', 'Muito pesada'] as const;

/** Tarefas repetitivas no SUAP e no SIAFI e o comando da paleta (Ctrl+K) que substitui cada uma. */
export const TAREFAS_PALETA: TarefaPaleta[] = [
  { id: 'upload', label: 'Anexar documento a um processo no SUAP', comando: 'upload <processo> ou atalho de upload com o tipo já preenchido' },
  { id: 'encaminhar', label: 'Encaminhar processo, com ou sem despacho', comando: 'enc <processo> e atalhos de destino' },
  { id: 'arvore', label: 'Consultar a árvore de documentos de um processo', comando: 'vis <processo>' },
  { id: 'ciencia', label: 'Solicitar ciência de interessados', comando: 'cie <processo>' },
  { id: 'clonar', label: 'Criar documento no SUAP a partir de um modelo', comando: 'atalhos de documento modelo' },
  { id: 'textos', label: 'Digitar textos que se repetem (nome do IFRN, leis, assinatura)', comando: 'atalhos de texto, como /ifrn e /lei14133' },
  { id: 'deducoes', label: 'Preencher deduções no SIAFI (DDF055, DOB035)', comando: 'Preencher dedução DDF055 e DOB035' },
  { id: 'codigos_deducao', label: 'Descobrir códigos de dedução, DARF e natureza por CNPJ', comando: 'Consultar códigos históricos de dedução' },
  { id: 'captura', label: 'Capturar telas da liquidação no SIAFI e anexar ao SUAP', comando: 'Capturar liquidação e printup' },
  { id: 'solicitar_financeiro', label: 'Somar liquidações para solicitar financeiro', comando: 'Solicitar financeiro (solrecfin)' },
  { id: 'busca_numero', label: 'Procurar um empenho, contrato ou processo pelo número', comando: 'busca direta na paleta' },
  { id: 'telas', label: 'Abrir telas do SIAGES, requisição ou pesquisa de preços', comando: 'navegação e ações rápidas' },
];

/** Quantas vezes por dia a pessoa estima fazer a tarefa (`dia` = média usada nas contas). */
export const VEZES_POR_DIA = [
  { label: 'Nunca', dia: 0 },
  { label: 'Menos de 1 por dia', dia: 0.3 },
  { label: '1 a 2 por dia', dia: 1.5 },
  { label: '3 a 5 por dia', dia: 4 },
  { label: '6 a 10 por dia', dia: 8 },
  { label: 'Mais de 10 por dia', dia: 15 },
] as const;

/** Quanto tempo a pessoa estima gastar cada vez (`min` = média usada nas contas). */
export const MINUTOS_POR_VEZ = [
  { label: 'Menos de 1 min', min: 0.5 },
  { label: '1 a 3 min', min: 2 },
  { label: '3 a 5 min', min: 4 },
  { label: '5 a 10 min', min: 7.5 },
  { label: '10 a 20 min', min: 15 },
  { label: 'Mais de 20 min', min: 25 },
] as const;

export const DIAS_UTEIS_SEMANA = 5;

/** Resposta de uma tarefa da paleta: índices em VEZES_POR_DIA e MINUTOS_POR_VEZ. */
export type RespostaPaleta = { vezes: number; minutos: number | null };

/** Horas por semana que a pessoa estima gastar na tarefa (0 se não faz ou não respondeu). */
export function horasSemanaTarefa(item: RespostaPaleta | undefined | null) {
  if (!item || typeof item.vezes !== 'number' || item.vezes <= 0 || item.minutos == null) return 0;
  const vezes = VEZES_POR_DIA[item.vezes]?.dia ?? 0;
  const minutos = MINUTOS_POR_VEZ[item.minutos]?.min ?? 0;
  return (vezes * minutos * DIAS_UTEIS_SEMANA) / 60;
}

export function paletaRespondida(item: RespostaPaleta | undefined | null) {
  return Boolean(item && typeof item.vezes === 'number' && (item.vezes === 0 || item.minutos != null));
}

export const OPCOES = {
  tempoServico: [
    { id: 'ate5', label: 'Até 5 anos' },
    { id: '6a15', label: '6 a 15 anos' },
    { id: '16a25', label: '16 a 25 anos' },
    { id: 'mais25', label: 'Mais de 25 anos' },
  ],
  familiaridade: [1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: String(n) })),
  atalhos: [
    { id: 'nunca', label: 'Nunca' },
    { id: 'as_vezes', label: 'Às vezes' },
    { id: 'sempre', label: 'Sempre' },
  ],
  fontes: [
    { id: 'siafi', label: 'SIAFI' },
    { id: 'tesouro_gerencial', label: 'Tesouro Gerencial' },
    { id: 'suap', label: 'SUAP' },
    { id: 'comprasnet', label: 'Comprasnet' },
    { id: 'transparencia', label: 'Portal da Transparência' },
    { id: 'planilhas', label: 'Planilhas próprias' },
    { id: 'colegas', label: 'E-mail ou colegas' },
    { id: 'siages', label: 'SIAGES' },
  ],
  horasPlanilhas: [
    { id: '0', label: 'Nenhuma' },
    { id: 'ate2', label: 'Até 2 h' },
    { id: '2a5', label: '2 a 5 h' },
    { id: '5a10', label: '5 a 10 h' },
    { id: 'mais10', label: 'Mais de 10 h' },
  ],
  relacaoSiages: [
    { id: 'nao_conheco', label: 'Não conheço' },
    { id: 'conheco', label: 'Conheço, mas não uso' },
    { id: 'as_vezes', label: 'Uso às vezes' },
    { id: 'semanal', label: 'Uso toda semana' },
  ],
  relacaoExtensao: [
    { id: 'nao_sabia', label: 'Não sabia que existia' },
    { id: 'nao_instalei', label: 'Sei, mas não instalei' },
    { id: 'sem_paleta', label: 'Instalei, mas não uso a paleta' },
    { id: 'usa_paleta', label: 'Uso a paleta (Ctrl+K)' },
  ],
  formatos: [
    { id: 'live', label: 'Live curta (até 1 h)' },
    { id: 'video', label: 'Vídeo curto para ver na hora' },
    { id: 'oficina', label: 'Oficina prática em grupo pequeno' },
    { id: 'colega', label: 'Colega do campus ao meu lado' },
    { id: 'passo_a_passo', label: 'Passo a passo escrito com imagens' },
    { id: 'plantao', label: 'Plantão de dúvidas' },
    { id: 'curso', label: 'Curso autoinstrucional com certificado' },
    { id: 'presencial', label: 'Encontro presencial' },
  ],
  turno: [
    { id: 'manha', label: 'Manhã' },
    { id: 'tarde', label: 'Tarde' },
    { id: 'tanto_faz', label: 'Tanto faz' },
  ],
  dedicacao: [
    { id: 'menos30', label: 'Menos de 30 min' },
    { id: '30a60', label: '30 min a 1 h' },
    { id: '1a2', label: '1 a 2 h' },
    { id: 'mais2', label: 'Mais de 2 h' },
  ],
} satisfies Record<string, Opcao[]>;

/** Ponto médio de cada faixa de horas semanais em planilhas paralelas. */
export const HORAS_PLANILHAS_MEDIA: Record<string, number> = { '0': 0, ate2: 1, '2a5': 3.5, '5a10': 7.5, mais10: 12 };

export const MAX_PRIORIDADES = 3;
/** Pergunta aberta antes da seção da paleta: as 3 tarefas repetitivas que mais consomem tempo. */
export const QTD_TAREFAS_REPETITIVAS = 3;
export const TAREFA_REPETITIVA_MAX = 200;
export const MAX_FORMATOS = 3;
export const TEXTO_LIVRE_MAX = 800;

export type RespostaDiagnostico = {
  campus_uasg: string;
  setor: string;
  tempo_servico: string | null;
  familiaridade: number | null;
  atalhos: string | null;
  dores: Record<string, number>;
  tarefas_repetitivas: string[];
  paleta: Record<string, RespostaPaleta>;
  prioridades: string[];
  fontes: string[];
  horas_planilhas: string | null;
  relacao_siages: string | null;
  relacao_extensao: string | null;
  formatos: string[];
  turno: string | null;
  dedicacao: string | null;
  tarefa_manual: string | null;
  observacoes: string | null;
};

export type RespostaDiagnosticoSalva = RespostaDiagnostico & {
  id: string;
  user_id: string;
  user_email: string | null;
  created_at: string;
  updated_at: string;
};

export function respostaVazia(campusUasg = ''): RespostaDiagnostico {
  return {
    campus_uasg: campusUasg,
    setor: '',
    tempo_servico: null,
    familiaridade: null,
    atalhos: null,
    dores: {},
    tarefas_repetitivas: ['', '', ''],
    paleta: {},
    prioridades: [],
    fontes: [],
    horas_planilhas: null,
    relacao_siages: null,
    relacao_extensao: null,
    formatos: [],
    turno: null,
    dedicacao: null,
    tarefa_manual: null,
    observacoes: null,
  };
}

/** Lista o que falta responder. Vazio = pode enviar. */
export function pendenciasResposta(resposta: RespostaDiagnostico): string[] {
  const faltas: string[] = [];
  if (!resposta.campus_uasg) faltas.push('campus');
  if (!resposta.setor) faltas.push('setor');
  if (resposta.familiaridade == null) faltas.push('familiaridade com sistemas');
  const dores = TAREFAS_DOR.filter((t) => resposta.dores[t.id] == null).length;
  if (dores) faltas.push(`${dores} tarefa(s) da seção 2`);
  const abertas = QTD_TAREFAS_REPETITIVAS - (resposta.tarefas_repetitivas ?? []).filter((t) => t.trim()).length;
  if (abertas > 0) faltas.push(`${abertas} tarefa(s) repetitiva(s) na pergunta aberta da seção 3`);
  const paleta = TAREFAS_PALETA.filter((t) => !paletaRespondida(resposta.paleta[t.id])).length;
  if (paleta) faltas.push(`${paleta} tarefa(s) da seção 3`);
  return faltas;
}

export function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((campus) => campus.codigo === codigo)?.nome ?? (codigo || 'Sem campus');
}

export function rotulo(opcoes: Opcao[], id: string | null | undefined) {
  return opcoes.find((opcao) => opcao.id === id)?.label ?? '';
}

const media = (valores: number[]) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : 0);

function contar(respostas: RespostaDiagnostico[], opcoes: Opcao[], pegar: (r: RespostaDiagnostico) => string | string[] | null) {
  return opcoes.map((opcao) => ({
    ...opcao,
    total: respostas.filter((r) => {
      const valor = pegar(r);
      return Array.isArray(valor) ? valor.includes(opcao.id) : valor === opcao.id;
    }).length,
  }));
}

/**
 * Índice de dor de uma tarefa (0 a 4): peso médio entre todos os respondentes,
 * contando como zero quem não faz a tarefa. Junta intensidade e alcance.
 */
export function indiceDor(respostas: RespostaDiagnostico[], tarefaId: string) {
  const valores = respostas.map((r) => r.dores?.[tarefaId]).filter((v): v is number => typeof v === 'number');
  return media(valores);
}

/** Média de horas por semana na tarefa, entre quem respondeu (quem não faz conta como zero). */
export function horasSemanaMedia(respostas: RespostaDiagnostico[], tarefaId: string) {
  const respondidas = respostas.map((r) => r.paleta?.[tarefaId]).filter(paletaRespondida);
  return media(respondidas.map(horasSemanaTarefa));
}

/** Parcela (0 a 1) que faz a tarefa ao menos de vez em quando. */
export function parcelaQueFaz(respostas: RespostaDiagnostico[], tarefaId: string) {
  const respondidas = respostas.map((r) => r.paleta?.[tarefaId]).filter(paletaRespondida);
  return respondidas.length ? respondidas.filter((item) => (item?.vezes ?? 0) > 0).length / respondidas.length : 0;
}

/** Horas por semana que a pessoa estima gastar no conjunto das tarefas da paleta. */
export function horasSemanaPaletaPessoa(resposta: RespostaDiagnostico) {
  return TAREFAS_PALETA.reduce((soma, t) => soma + horasSemanaTarefa(resposta.paleta?.[t.id]), 0);
}

export function resumirDiagnostico(respostas: RespostaDiagnostico[]) {
  const total = respostas.length;
  const horas = respostas
    .map((r) => (r.horas_planilhas ? HORAS_PLANILHAS_MEDIA[r.horas_planilhas] : undefined))
    .filter((v): v is number => typeof v === 'number');

  const dores = TAREFAS_DOR.map((tarefa) => ({ ...tarefa, indice: indiceDor(respostas, tarefa.id) })).sort((a, b) => b.indice - a.indice);
  const paleta = TAREFAS_PALETA.map((tarefa) => ({ ...tarefa, horasSemana: horasSemanaMedia(respostas, tarefa.id), parcelaFaz: parcelaQueFaz(respostas, tarefa.id) })).sort((a, b) => b.horasSemana - a.horasSemana);
  const prioridades = TAREFAS_DOR.map((tarefa) => ({ ...tarefa, total: respostas.filter((r) => r.prioridades?.includes(tarefa.id)).length }))
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total);

  const campiMap = new Map<string, number>();
  respostas.forEach((r) => campiMap.set(r.campus_uasg, (campiMap.get(r.campus_uasg) ?? 0) + 1));
  const porCampus = [...campiMap.entries()].map(([codigo, n]) => ({ codigo, nome: campusNome(codigo), total: n })).sort((a, b) => b.total - a.total);

  const topDores = dores.slice(0, 8);
  const porSetor = SETORES.map((setor) => {
    const doSetor = respostas.filter((r) => r.setor === setor.id);
    return { ...setor, total: doSetor.length, indices: topDores.map((t) => indiceDor(doSetor, t.id)) };
  }).filter((s) => s.total > 0);

  return {
    total,
    campiComResposta: campiMap.size,
    horasPlanilhasMedia: media(horas),
    parcelaSemAtalhos: total ? respostas.filter((r) => r.atalhos === 'nunca').length / total : 0,
    horasPaletaSemanaMedia: media(respostas.map(horasSemanaPaletaPessoa)),
    horasPaletaSemanaTotal: respostas.reduce((soma, r) => soma + horasSemanaPaletaPessoa(r), 0),
    parcelaUsaPaleta: total ? respostas.filter((r) => r.relacao_extensao === 'usa_paleta').length / total : 0,
    dores,
    paleta,
    prioridades,
    porCampus,
    porSetor,
    topDores,
    formatos: contar(respostas, OPCOES.formatos, (r) => r.formatos).sort((a, b) => b.total - a.total),
    familiaridade: contar(respostas, OPCOES.familiaridade, (r) => (r.familiaridade == null ? null : String(r.familiaridade))),
    tempoServico: contar(respostas, OPCOES.tempoServico, (r) => r.tempo_servico),
    extensao: contar(respostas, OPCOES.relacaoExtensao, (r) => r.relacao_extensao),
    fontes: contar(respostas, OPCOES.fontes, (r) => r.fontes).sort((a, b) => b.total - a.total),
  };
}

export type ResumoDiagnostico = ReturnType<typeof resumirDiagnostico>;

/** CSV com separador `;` (abre direto no Excel em português). */
export function diagnosticoParaCsv(respostas: (RespostaDiagnostico & { created_at?: string })[]) {
  const cabecalho = [
    'enviado_em', 'campus', 'setor', 'tempo_servico', 'familiaridade', 'atalhos',
    ...TAREFAS_DOR.map((t) => `dor_${t.id}`),
    'tarefa_repetitiva_1', 'tarefa_repetitiva_2', 'tarefa_repetitiva_3',
    ...TAREFAS_PALETA.flatMap((t) => [`paleta_${t.id}_vezes_dia`, `paleta_${t.id}_minutos_vez`, `paleta_${t.id}_horas_semana`]),
    'prioridades', 'fontes', 'horas_planilhas', 'relacao_siages', 'relacao_extensao', 'formatos', 'turno', 'dedicacao', 'tarefa_manual', 'observacoes',
  ];
  const q = (valor: unknown) => `"${String(valor ?? '').replace(/"/g, '""')}"`;
  const linhas = respostas.map((r) => [
    r.created_at ?? '',
    campusNome(r.campus_uasg),
    rotulo(SETORES, r.setor),
    rotulo(OPCOES.tempoServico, r.tempo_servico),
    r.familiaridade ?? '',
    rotulo(OPCOES.atalhos, r.atalhos),
    ...TAREFAS_DOR.map((t) => r.dores?.[t.id] ?? ''),
    ...[0, 1, 2].map((i) => r.tarefas_repetitivas?.[i] ?? ''),
    ...TAREFAS_PALETA.flatMap((t) => {
      const item = r.paleta?.[t.id];
      return [
        item ? VEZES_POR_DIA[item.vezes]?.label ?? '' : '',
        item?.minutos != null ? MINUTOS_POR_VEZ[item.minutos]?.label ?? '' : '',
        item ? String(Math.round(horasSemanaTarefa(item) * 10) / 10).replace('.', ',') : '',
      ];
    }),
    (r.prioridades ?? []).map((id) => rotulo(TAREFAS_DOR, id)).join(' | '),
    (r.fontes ?? []).map((id) => rotulo(OPCOES.fontes, id)).join(' | '),
    rotulo(OPCOES.horasPlanilhas, r.horas_planilhas),
    rotulo(OPCOES.relacaoSiages, r.relacao_siages),
    rotulo(OPCOES.relacaoExtensao, r.relacao_extensao),
    (r.formatos ?? []).map((id) => rotulo(OPCOES.formatos, id)).join(' | '),
    rotulo(OPCOES.turno, r.turno),
    rotulo(OPCOES.dedicacao, r.dedicacao),
    r.tarefa_manual ?? '',
    r.observacoes ?? '',
  ].map(q).join(';'));
  return [cabecalho.join(';'), ...linhas].join('\n');
}

/** Respostas fictícias, geradas na hora e nunca salvas, só para ver os gráficos antes de haver dados. */
export function gerarRespostasExemplo(quantidade = 84, semente = 7): RespostaDiagnostico[] {
  let seed = semente;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(lista: T[]) => lista[Math.floor(rnd() * lista.length)];
  const pesoPorSetor: Record<string, string[]> = {
    direcao: ['saldo', 'planejamento', 'relatorios', 'contratos'],
    orcamento: ['saldo', 'empenhos', 'liquidacao', 'pfs', 'retencoes', 'descentralizacoes'],
    compras: ['pesquisa_precos', 'atas', 'artefatos', 'requisicoes'],
    contratos: ['contratos', 'fiscalizacao', 'liquidacao'],
    fiscal: ['fiscalizacao', 'contratos'],
  };
  const paletaFrequente = ['upload', 'encaminhar', 'textos', 'busca_numero'];
  const campi = IFRN_CAMPUSES.map((c) => c.codigo);
  return Array.from({ length: quantidade }, () => {
    const setor = pick(SETORES).id;
    const pesadas = pesoPorSetor[setor] ?? ['requisicoes', 'relatorios', 'normas'];
    return {
      campus_uasg: pick(campi),
      setor,
      tempo_servico: pick(OPCOES.tempoServico).id,
      familiaridade: 1 + Math.floor(rnd() * 5),
      atalhos: pick(OPCOES.atalhos).id,
      dores: Object.fromEntries(TAREFAS_DOR.map((t) => [t.id, pesadas.includes(t.id) ? 2 + Math.floor(rnd() * 3) : rnd() < 0.55 ? 0 : 1 + Math.floor(rnd() * 2)])),
      paleta: Object.fromEntries(TAREFAS_PALETA.map((t) => {
        const vezes = Math.floor(rnd() * (paletaFrequente.includes(t.id) ? 6 : 3));
        return [t.id, { vezes, minutos: vezes === 0 ? null : Math.floor(rnd() * 5) }];
      })),
      prioridades: pesadas.slice(0, 3),
      tarefas_repetitivas: [pick(['Anexar documentos no SUAP', 'Encaminhar processos', 'Conferir notas fiscais']), pick(['Preencher deduções no SIAFI', 'Montar planilha de saldo', 'Responder e-mails de cobrança']), pick(['Digitar despachos parecidos', 'Procurar empenho pelo número', 'Consultar atas com saldo'])],
      fontes: OPCOES.fontes.filter(() => rnd() < 0.4).map((f) => f.id),
      horas_planilhas: pick(OPCOES.horasPlanilhas).id,
      relacao_siages: pick(OPCOES.relacaoSiages).id,
      relacao_extensao: pick(OPCOES.relacaoExtensao).id,
      formatos: OPCOES.formatos.filter(() => rnd() < 0.3).slice(0, 3).map((f) => f.id),
      turno: pick(OPCOES.turno).id,
      dedicacao: pick(OPCOES.dedicacao).id,
      tarefa_manual: rnd() < 0.25
        ? pick([
          'Montar a planilha de saldo dos contratos toda semana',
          'Anexar prints do SIAFI um a um no processo',
          'Conferir as retenções de cada nota fiscal',
          'Procurar a ata com saldo para o item que preciso',
          'Responder à direção quanto ainda temos de crédito',
        ])
        : null,
      observacoes: null,
    };
  });
}
