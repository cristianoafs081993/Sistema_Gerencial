import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import {
  ContratoAlertas,
  ContratoCronogramaAno,
  ContratoEmpenhosLista,
  ContratoExecucaoResumo,
  ContratoGestaoResumo,
  ContratoTermosResumo,
  diasParadaFatura,
  ordenarFaturasPendentesPrimeiro,
  referenciasDaFatura,
  type ContratoExecucao,
} from '@/components/contratos/ContratoResumoGestor';
import type { ContratoApiFaturaRow, ContratoApiHistoricoRow, ContratoApiRecursoRow, ContratoApiRow } from '@/services/contratosApi';

const findLicitacaoDeOrigem = vi.fn();
vi.mock('@/services/licitacoesPncp', () => ({
  licitacoesPncpService: { findLicitacaoDeOrigem: (...args: unknown[]) => findLicitacaoDeOrigem(...args) },
}));

const ANO = new Date().getFullYear();
const iso = (deltaDias: number) => new Date(Date.now() + deltaDias * 86_400_000).toISOString().slice(0, 10);

const contrato = (over: Partial<ContratoApiRow> = {}): ContratoApiRow => ({
  id: 'c1', api_contrato_id: 1, numero: '00111/2025', fornecedor_nome: 'Fornecedor', unidade_codigo: '158366', unidade_nome: null,
  unidade_origem_codigo: null, unidade_origem_nome: null, objeto: null, processo: null, vigencia_inicio: '2025-04-13', vigencia_fim: iso(400),
  valor_global: 100, valor_acumulado: 100, situacao: true, situacao_derivada: true, updated_at: '', ...over,
});

const fatura = (over: Partial<ContratoApiFaturaRow>): ContratoApiFaturaRow => ({
  id: 'f', contrato_api_id: 'c1', api_fatura_id: 1, numero_instrumento_cobranca: '1', situacao: 'Pago', valor_bruto: 100, valor_liquido: 100,
  data_emissao: '2026-01-10', data_pagamento: null, ...over,
});

const recurso = (over: Partial<ContratoApiRecursoRow>): ContratoApiRecursoRow => ({
  id: Math.random().toString(), contrato_api_id: 'c1', tipo_recurso: 'cronograma', api_registro_id: 1, ...over,
});

const execucao = (rows: ContratoExecucao['rows']): ContratoExecucao => ({ valorGlobal: 1000, empenhado: 500, rows });

describe('ContratoResumoGestor', () => {
  beforeEach(() => findLicitacaoDeOrigem.mockReset());
  afterEach(() => vi.useRealTimers());

  it('mostra a execução como pago, liquidado a pagar e saldo, com atalho para faturas pendentes', () => {
    const onVerFaturas = vi.fn();
    render(
      <ContratoExecucaoResumo
        execution={execucao([{ id: '1', numero: `${ANO}NE000001`, valor: 500, liquidado: 300, pago: 200, saldo: 200, fonte: '', tipo: 'Exercício' }])}
        faturasPendentes={2}
        onVerFaturas={onVerFaturas}
      />,
    );
    expect(screen.getByRole('img', { name: /Pago R\$\s200,00, Liquidado a pagar R\$\s100,00, Saldo a liquidar R\$\s200,00/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /2 faturas pendentes/ }));
    expect(onVerFaturas).toHaveBeenCalled();
  });

  it('não alerta falta de empenho no ano, mas alerta vigência perto do fim', () => {
    render(
      <ContratoAlertas
        contrato={contrato({ vigencia_fim: iso(45), prorrogavel: 'Sim' })}
        execution={execucao([{ id: '1', numero: `${ANO - 1}NE000001`, valor: 10, liquidado: 0, pago: 0, saldo: 10, fonte: '', tipo: 'RAP' }])}
        recursos={[]}
        faturas={[]}
      />,
    );
    const lista = screen.getByRole('list', { name: 'Pontos de atenção' });
    expect(within(lista).queryByText(/sem empenho em/)).not.toBeInTheDocument();
    expect(within(lista).getByText(/Vigência termina em/)).toHaveTextContent('prorrogável');
  });

  it('não mostra pontos de atenção quando está tudo em ordem', () => {
    const { container } = render(
      <ContratoAlertas
        contrato={contrato()}
        execution={execucao([{ id: '1', numero: `${ANO}NE000001`, valor: 1_000_000, liquidado: 0, pago: 0, saldo: 1_000_000, fonte: '', tipo: 'Exercício' }])}
        recursos={[recurso({ raw_data: { anoref: String(ANO), mesref: '01' }, valor: 1000 })]}
        faturas={[]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('avisa quando o saldo do ano não cobre a despesa mensal do cronograma', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${ANO}-03-15T12:00:00`));
    render(
      <ContratoAlertas
        contrato={contrato({ vigencia_fim: `${ANO + 1}-06-30` })}
        execution={execucao([{ id: '1', numero: `${ANO}NE000001`, valor: 3000, liquidado: 0, pago: 0, saldo: 2500, fonte: '', tipo: 'Exercício' }])}
        recursos={[recurso({ raw_data: { anoref: String(ANO), mesref: '03' }, valor: 1000 })]}
        faturas={[]}
      />,
    );
    expect(screen.getByText(/cobre até/)).toHaveTextContent('cobre até abr');
  });

  it('avisa garantia que vence antes do contrato', () => {
    render(
      <ContratoAlertas
        contrato={contrato({ vigencia_fim: iso(400) })}
        execution={execucao([{ id: '1', numero: `${ANO}NE000001`, valor: 1, liquidado: 0, pago: 0, saldo: 1, fonte: '', tipo: 'Exercício' }])}
        recursos={[recurso({ tipo_recurso: 'garantias', vencimento: iso(200) })]}
        faturas={[]}
      />,
    );
    expect(screen.getByText(/Garantia vence em/)).toHaveTextContent('antes do fim do contrato');
  });

  it('liga o contrato ao pregão de origem e lista gestor e fiscais ativos', async () => {
    findLicitacaoDeOrigem.mockResolvedValue({ numeroControlePncp: '10877412000168-1-000344/2024', srp: false });
    render(
      <MemoryRouter>
        <ContratoGestaoResumo
          contrato={contrato({ modalidade: 'Pregão', licitacao_numero: '90010/2024', unidade_compra: '158366' })}
          recursos={[
            recurso({ tipo_recurso: 'responsaveis', situacao: 'Ativo', raw_data: { usuario: '- MARIA DA SILVA', funcao_id: 'Gestor' } }),
            recurso({ tipo_recurso: 'responsaveis', situacao: 'Inativo', raw_data: { usuario: '- JOAO ANTIGO', funcao_id: 'Fiscal Titular' } }),
            recurso({ tipo_recurso: 'garantias', valor: 6543.6, raw_data: { tipo: 'Seguro Garantia', vencimento: '2028-02-26' } }),
          ]}
        />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: /Pregão 90010\/2024/ });
    expect(link).toHaveAttribute('href', '/licitacoes-pregoes?pncp=10877412000168-1-000344%2F2024');
    expect(screen.getByText('Maria da Silva')).toBeInTheDocument();
    expect(screen.queryByText(/Joao Antigo/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Seguro Garantia/)).toHaveTextContent('até 26/02/2028');
  });

  it('não procura pregão para contrato de dispensa', () => {
    render(
      <MemoryRouter>
        <ContratoGestaoResumo contrato={contrato({ modalidade: 'Dispensa', licitacao_numero: '90001/2025', unidade_compra: '158366' })} recursos={[]} />
      </MemoryRouter>,
    );
    expect(findLicitacaoDeOrigem).not.toHaveBeenCalled();
    expect(screen.getByText(/Dispensa 90001\/2025/)).toBeInTheDocument();
  });

  it('conta prorrogações de prazo pelos aditivos de vigência', () => {
    const termo = (over: Partial<ContratoApiHistoricoRow>) => ({ id: Math.random().toString(), contrato_api_id: 'c1', api_historico_id: 1, numero: null, observacao: null, ug: null, codigo_unidade_origem: null, nome_unidade_origem: null, data_publicacao: null, vigencia_inicio: null, vigencia_fim: null, valor_inicial: null, valor_global: null, num_parcelas: null, valor_parcela: null, novo_valor_global: null, novo_num_parcelas: null, novo_valor_parcela: null, data_inicio_novo_valor: null, retroativo: null, retroativo_valor: null, situacao_contrato: null, qualificacao_termo: null, data_assinatura: null, tipo: null, ...over }) as ContratoApiHistoricoRow;
    render(
      <ContratoTermosResumo
        contrato={contrato({ prorrogavel: 'Sim' })}
        historico={[
          termo({ tipo: 'Contrato', data_assinatura: '2022-05-02' }),
          termo({ tipo: 'Termo Aditivo', qualificacao_termo: [{ codigo: 2, descricao: 'VIGÊNCIA' }] }),
          termo({ tipo: 'Termo Aditivo', qualificacao_termo: [{ codigo: 4, descricao: 'REAJUSTE' }] }),
          termo({ tipo: 'Termo de Apostilamento' }),
        ]}
      />,
    );
    const valor = (rotulo: string) => screen.getByText(rotulo).nextElementSibling;
    expect(valor('Prorrogações de prazo')).toHaveTextContent('1');
    expect(valor('Aditivos / apostilamentos')).toHaveTextContent('2 / 1');
    expect(valor('Desde')).toHaveTextContent('02/05/2022');
  });

  it('lê o mês de referência da fatura em dados_referencia e compara com o cronograma', () => {
    const f = fatura({ raw_data: { dados_referencia: [{ anoref: String(ANO), mesref: '01', valorref: '1.234,56' }] } });
    expect(referenciasDaFatura(f)).toEqual([{ ano: ANO, mes: 1, valor: 1234.56 }]);
    render(<ContratoCronogramaAno recursos={[recurso({ raw_data: { anoref: String(ANO), mesref: '01' }, valor: 1500 })]} faturas={[f]} />);
    expect(screen.getByText('jan').parentElement).toHaveTextContent('R$ 1.234,56 / R$ 1.500,00');
  });

  it('ordena faturas pendentes primeiro e calcula dias parada', () => {
    const paga = fatura({ id: 'paga', situacao: 'Pago', data_emissao: '2026-05-01' });
    const pendente = fatura({ id: 'pend', situacao: 'Siafi Erro', data_emissao: iso(-80), data_ateste: null });
    expect(ordenarFaturasPendentesPrimeiro([paga, pendente]).map((f) => f.id)).toEqual(['pend', 'paga']);
    expect(diasParadaFatura(pendente)).toBe(80);
    expect(diasParadaFatura(paga)).toBeNull();
  });

  it('separa exercício e RAP nos empenhos e esconde RAP zerado atrás de um botão', () => {
    render(
      <ContratoEmpenhosLista
        execution={execucao([
          { id: '1', numero: `${ANO}NE000017`, valor: 46757.52, liquidado: 28234.62, pago: 28234.62, saldo: 18522.9, fonte: '', tipo: 'Exercício' },
          { id: '2', numero: `${ANO - 1}NE000303`, valor: 0, liquidado: 0, pago: 0, saldo: 0, fonte: '', tipo: 'RAP' },
        ])}
      />,
    );
    const table = screen.getByRole('table', { name: 'Empenhos do campus' });
    expect(within(table).queryByText(`${ANO - 1}NE000303`)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mostrar 1 empenho de RAP zerado/ }));
    expect(within(table).getByText(`${ANO - 1}NE000303`)).toBeInTheDocument();
    expect(within(table).getByText('Restos a pagar')).toBeInTheDocument();
  });
});
