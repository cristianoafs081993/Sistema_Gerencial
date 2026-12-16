import * as XLSX from 'xlsx';

import { arredondarCentavos, formatarCpf } from '@/lib/bolsas';

// Lista de pagamento das bolsas para a COFIN.
// O formato exato que a COFIN pede ainda não foi definido: todo o layout fica neste arquivo
// (colunas, ordem, nome do arquivo). Para trocar, mude BOLSA_LISTA_COLUNAS e montarLinhasListaPagamento.

export type ItemListaPagamento = {
  nome: string;
  cpf: string;
  matricula: string;
  projeto: string;
  chavePix: string;
  banco: string;
  agencia: string;
  conta: string;
  valor: number;
};

export const BOLSA_LISTA_COLUNAS = [
  'Nº',
  'Nome',
  'CPF',
  'Matrícula',
  'Projeto',
  'Chave Pix',
  'Banco',
  'Agência',
  'Conta',
  'Valor (R$)',
] as const;

export type LinhaListaPagamento = Record<(typeof BOLSA_LISTA_COLUNAS)[number], string | number>;

export function montarLinhasListaPagamento(itens: ItemListaPagamento[]): LinhaListaPagamento[] {
  const ordenados = itens.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const linhas: LinhaListaPagamento[] = ordenados.map((item, indice) => ({
    'Nº': indice + 1,
    Nome: item.nome.trim(),
    CPF: formatarCpf(item.cpf),
    Matrícula: item.matricula.trim(),
    Projeto: item.projeto.trim(),
    'Chave Pix': item.chavePix.trim(),
    Banco: item.banco.trim(),
    Agência: item.agencia.trim(),
    Conta: item.conta.trim(),
    'Valor (R$)': arredondarCentavos(item.valor),
  }));
  const total = arredondarCentavos(ordenados.reduce((soma, item) => soma + Number(item.valor), 0));
  linhas.push({
    'Nº': '',
    Nome: `TOTAL (${ordenados.length} bolsista${ordenados.length === 1 ? '' : 's'})`,
    CPF: '',
    Matrícula: '',
    Projeto: '',
    'Chave Pix': '',
    Banco: '',
    Agência: '',
    Conta: '',
    'Valor (R$)': total,
  });
  return linhas;
}

/** Itens sem chave Pix e sem conta não podem ser pagos: a tela avisa antes de gerar a lista. */
export function itensSemDadosDePagamento(itens: ItemListaPagamento[]) {
  return itens.filter((item) => !item.chavePix.trim() && !(item.banco.trim() && item.agencia.trim() && item.conta.trim()));
}

/** Nome do arquivo: data de criação do lote (AAAA-MM-DD) e empenho. */
export function nomeArquivoListaPagamento(criadoEm: string, empenho: string, extensao: 'csv' | 'xlsx') {
  const competencia = (criadoEm || '').slice(0, 10) || 'sem-data';
  const empenhoLimpo = empenho.replace(/[^\w-]+/g, '') || 'sem-empenho';
  return `lista-pagamento-bolsas-${competencia}-${empenhoLimpo}.${extensao}`;
}

const celulaCsv = (valor: string | number) => {
  const texto = typeof valor === 'number' ? valor.toFixed(2).replace('.', ',') : valor;
  return /[;"\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

/** CSV com ; e vírgula decimal, como o Excel em português abre sem ajuste. */
export function gerarCsvListaPagamento(linhas: LinhaListaPagamento[]) {
  const cabecalho = BOLSA_LISTA_COLUNAS.join(';');
  const corpo = linhas.map((linha) =>
    BOLSA_LISTA_COLUNAS.map((coluna) => (coluna === 'Nº' ? String(linha[coluna]) : celulaCsv(linha[coluna]))).join(';'),
  );
  return `\uFEFF${[cabecalho, ...corpo].join('\r\n')}\r\n`;
}

export function gerarXlsxListaPagamento(linhas: LinhaListaPagamento[]): ArrayBuffer {
  const planilha = XLSX.utils.json_to_sheet(linhas, { header: [...BOLSA_LISTA_COLUNAS] });
  planilha['!cols'] = [{ wch: 4 }, { wch: 36 }, { wch: 15 }, { wch: 14 }, { wch: 36 }, { wch: 30 }, { wch: 18 }, { wch: 10 }, { wch: 14 }, { wch: 12 }];
  const pasta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(pasta, planilha, 'Lista de pagamento');
  return XLSX.write(pasta, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}
