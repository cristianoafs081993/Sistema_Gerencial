// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import {
  BOLSA_LISTA_COLUNAS,
  gerarCsvListaPagamento,
  gerarXlsxListaPagamento,
  itensSemDadosDePagamento,
  montarLinhasListaPagamento,
  nomeArquivoListaPagamento,
  type ItemListaPagamento,
} from '@/lib/bolsaListaPagamento';

const item = (nome: string, valor: number, extra: Partial<ItemListaPagamento> = {}): ItemListaPagamento => ({
  nome,
  cpf: '52998224725',
  matricula: '2026100',
  projeto: 'Robótica; nas escolas',
  chavePix: 'pix@exemplo.com',
  banco: '',
  agencia: '',
  conta: '',
  valor,
  ...extra,
});

describe('lista de pagamento das bolsas', () => {
  it('ordena por nome, numera e fecha com o total', () => {
    const linhas = montarLinhasListaPagamento([item('Bruno', 400.1), item('Ana', 700)]);
    expect(linhas.map((l) => l.Nome)).toEqual(['Ana', 'Bruno', 'TOTAL (2 bolsistas)']);
    expect(linhas[0]['Nº']).toBe(1);
    expect(linhas[0].CPF).toBe('529.982.247-25');
    expect(linhas[2]['Valor (R$)']).toBe(1100.1);
  });

  it('aponta quem nao tem chave Pix nem conta completa', () => {
    const semDados = itensSemDadosDePagamento([
      item('Com Pix', 1),
      item('Com conta', 1, { chavePix: '', banco: '001', agencia: '1234', conta: '5678-9' }),
      item('Conta incompleta', 1, { chavePix: '', banco: '001', agencia: '', conta: '5678-9' }),
    ]);
    expect(semDados.map((i) => i.nome)).toEqual(['Conta incompleta']);
  });

  it('gera CSV com ponto e virgula, virgula decimal e campos protegidos', () => {
    const csv = gerarCsvListaPagamento(montarLinhasListaPagamento([item('Ana', 700)]));
    const linhas = csv.slice(1).trim().split('\r\n');
    expect(csv.charCodeAt(0) === 0xfeff).toBe(true);
    expect(linhas[0]).toBe(BOLSA_LISTA_COLUNAS.join(';'));
    expect(linhas[1]).toContain('"Robótica; nas escolas"');
    expect(linhas[1].endsWith(';700,00')).toBe(true);
    expect(linhas[2]).toContain('TOTAL (1 bolsista)');
  });

  it('gera planilha legivel com as mesmas colunas', () => {
    const buffer = gerarXlsxListaPagamento(montarLinhasListaPagamento([item('Ana', 700)]));
    const planilha = XLSX.read(buffer, { type: 'array' });
    const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(planilha.Sheets[planilha.SheetNames[0]]);
    expect(Object.keys(linhas[0])).toEqual([...BOLSA_LISTA_COLUNAS]);
    expect(linhas[0].Nome).toBe('Ana');
  });

  it('da um nome de arquivo com a data do lote e o empenho', () => {
    expect(nomeArquivoListaPagamento('2026-12-15T15:00:00Z', '2026NE000123', 'xlsx')).toBe('lista-pagamento-bolsas-2026-12-15-2026NE000123.xlsx');
  });
});
