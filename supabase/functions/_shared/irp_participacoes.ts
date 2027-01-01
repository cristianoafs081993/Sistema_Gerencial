// Regras puras da varredura de participações do IFRN em IRPs de qualquer órgão.
// A lista de UASGs e a contagem por situação são as mesmas de src/lib (teste em
// src/lib/__tests__/irpParticipacoesVarredura.test.ts).

export const IFRN_UASGS = [
  '152711', '152756', '152757', '154582', '154838', '154839', '154840', '158155', '158365', '158366',
  '158367', '158368', '158369', '158370', '158371', '158372', '158373', '158374', '158375',
];

type Raw = Record<string, unknown>;

export type LinhaParticipacao = {
  uasg_participante: string;
  numero_irp: string | null;
  nome_uasg_gerenciadora: string | null;
  contratacao: string | null;
  tipo_contratacao: string | null;
  titulo: string | null;
  valor_estimado: number | null;
  data_abertura: string | null;
  data_conclusao_estimada: string | null;
  data_fim_validade_ata: string | null;
  situacao: string | null;
  total_manifestacoes: number;
  itens_manifestados: number;
  aceitas: number;
  em_analise: number;
  recusadas: number;
  quantidade_total: number;
  ultima_avaliacao: string | null;
  ultimo_registro: string | null;
};

const texto = (value: unknown) => {
  const t = value === null || value === undefined ? '' : String(value).trim();
  return t || null;
};
const numero = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const data = (value: unknown) => texto(value)?.slice(0, 10) ?? null;
const maior = (a: string | null, b: string | null) => (b && (!a || b > a) ? b : a);

/** Uma linha por campus do IFRN que se manifestou na IRP. */
export function montarParticipacoes(irp: unknown, manifestacoes: unknown[]): LinhaParticipacao[] {
  const i = (irp ?? {}) as Raw;
  const porUasg = new Map<string, { linha: LinhaParticipacao; itens: Set<number> }>();

  for (const entrada of manifestacoes) {
    const m = (entrada ?? {}) as Raw;
    const uasg = texto(m.uasgParticipante);
    if (!uasg || !IFRN_UASGS.includes(uasg)) continue;

    let grupo = porUasg.get(uasg);
    if (!grupo) {
      grupo = {
        itens: new Set(),
        linha: {
          uasg_participante: uasg,
          numero_irp: texto(i.numeroIrp),
          nome_uasg_gerenciadora: texto(i.nomeUasgGerenciadora),
          contratacao: texto(i.contratacao),
          tipo_contratacao: texto(i.tipoContratacao),
          titulo: texto(i.titulo),
          valor_estimado: numero(i.valorEstimado),
          data_abertura: data(i.dataAbertura),
          data_conclusao_estimada: data(i.dataConclusaoEstimada),
          data_fim_validade_ata: data(i.dataFimValidadeAta),
          situacao: texto(i.situacao),
          total_manifestacoes: 0,
          itens_manifestados: 0,
          aceitas: 0,
          em_analise: 0,
          recusadas: 0,
          quantidade_total: 0,
          ultima_avaliacao: null,
          ultimo_registro: null,
        },
      };
      porUasg.set(uasg, grupo);
    }

    const { linha, itens } = grupo;
    const item = numero(m.numeroItem);
    if (item !== null) itens.add(item);
    linha.total_manifestacoes += 1;
    linha.itens_manifestados = itens.size;
    linha.quantidade_total += numero(m.quantidadeTotal) ?? 0;
    linha.ultima_avaliacao = maior(linha.ultima_avaliacao, texto(m.dataAvaliacao));
    linha.ultimo_registro = maior(linha.ultimo_registro, texto(m.dataHoraRegistro));

    const situacao = (texto(m.situacao) ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (situacao.includes('aceita')) linha.aceitas += 1;
    else if (situacao.includes('analise')) linha.em_analise += 1;
    else if (situacao.includes('recusada') || situacao.includes('rejeitada')) linha.recusadas += 1;
  }

  return Array.from(porUasg.values(), (grupo) => grupo.linha);
}
