import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import BolsaProjetoDetalhe from '@/pages/BolsaProjetoDetalhe';
import type { BolsaParcela, BolsaProjeto } from '@/lib/bolsas';

const { projeto, parcelas, servico } = vi.hoisted(() => {
  const projeto: BolsaProjeto = {
    id: 'p1',
    org_id: 'org-1',
    campus_uasg: '158366',
    titulo: 'Projeto Teste',
    tipo: 'extensao',
    edital: '',
    processo_suap: '',
    empenho: '2026NE1',
    vigencia_inicio: null,
    vigencia_fim: null,
    orientador_user_id: null,
    orientador_nome: 'Maria',
    orientador_matricula: '123',
    orientador_email: '',
    orcamento_total: 1000,
    situacao: 'ativo',
    observacoes: '',
    created_at: '',
    updated_at: '',
  };
  const parcela = (numero: number): BolsaParcela => ({
    id: `pa${numero}`,
    bolsista_id: 'b1',
    projeto_id: 'p1',
    numero,
    valor: 100,
    situacao: 'prevista',
    competencia_id: null,
    lote_id: null,
    ob_numero: '',
    pago_em: null,
  });
  const parcelas = [parcela(1), parcela(2), parcela(3)];
  projeto.processo_suap = '23035.000123/2026-11';
  const servico = {
    obterProjeto: vi.fn(),
    listarBolsistas: vi.fn(),
    listarParcelas: vi.fn(),
    listarDocumentosModelo: vi.fn(),
    listarCompetencias: vi.fn(),
    podeGerirProjeto: vi.fn(),
    abrirCompetencia: vi.fn(),
    iniciarAnexacaoSuap: vi.fn(),
    listarDocumentos: vi.fn(),
  };
  return { projeto, parcelas, servico };
});

vi.mock('@/services/bolsasService', async (original) => ({ ...(await original<typeof import('@/services/bolsasService')>()), bolsasService: servico }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ userCampus: { nome: 'Campus Currais Novos' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('BolsaProjetoDetalhe', () => {
  it('pede documentos de varias parcelas marcadas de uma vez', async () => {
    servico.obterProjeto.mockResolvedValue(projeto);
    servico.listarBolsistas.mockResolvedValue([]);
    servico.listarParcelas.mockResolvedValue(parcelas);
    servico.listarDocumentosModelo.mockResolvedValue([
      { id: 'm1', projeto_id: 'p1', titulo: 'Frequência', instrucoes: '', obrigatorio: true, anexar_no_suap: true, suap_tipo_documento: '', ordem: 1 },
    ]);
    servico.listarCompetencias.mockResolvedValue([]);
    servico.podeGerirProjeto.mockResolvedValue(true);
    servico.abrirCompetencia.mockResolvedValue('c1');

    render(
      <MemoryRouter initialEntries={['/bolsas/projeto/p1']}>
        <Routes>
          <Route path="/bolsas/projeto/:projetoId" element={<BolsaProjetoDetalhe />} />
        </Routes>
      </MemoryRouter>,
    );

    const aba = await screen.findByRole('tab', { name: 'Financeiro' });
    fireEvent.mouseDown(aba);
    fireEvent.click(aba);

    const botao = await screen.findByRole('button', { name: /Pedir documentos/ });
    expect(botao).toBeDisabled();
    expect(screen.getByText('Saldo livre')).toBeInTheDocument();
    expect(screen.queryByLabelText('Prazo do orientador')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar 1ª parcela' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar 3ª parcela' }));
    fireEvent.click(screen.getByRole('button', { name: /Pedir documentos \(2\)/ }));

    await waitFor(() => expect(servico.abrirCompetencia).toHaveBeenCalledTimes(2));
    expect(servico.abrirCompetencia).toHaveBeenNthCalledWith(1, 'p1', 1, null);
    expect(servico.abrirCompetencia).toHaveBeenNthCalledWith(2, 'p1', 3, null);
  });

  it('gera despacho e anexa no processo as parcelas marcadas', async () => {
    servico.obterProjeto.mockResolvedValue(projeto);
    servico.listarBolsistas.mockResolvedValue([{ id: 'b1', nome: 'Ana Souza', matricula: '2026001' }]);
    servico.listarParcelas.mockResolvedValue(parcelas.map((p) => ({ ...p, competencia_id: p.numero === 1 ? 'c1' : null })));
    servico.listarDocumentosModelo.mockResolvedValue([]);
    servico.listarCompetencias.mockResolvedValue([
      { id: 'c1', projeto_id: 'p1', numero: 1, prazo: null, situacao: 'aprovada', enviado_em: null, avaliado_em: null, observacao: '' },
    ]);
    servico.podeGerirProjeto.mockResolvedValue(true);
    servico.iniciarAnexacaoSuap.mockResolvedValue(2);
    servico.listarDocumentos.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/bolsas/projeto/p1']}>
        <Routes>
          <Route path="/bolsas/projeto/:projetoId" element={<BolsaProjetoDetalhe />} />
        </Routes>
      </MemoryRouter>,
    );
    const aba = await screen.findByRole('tab', { name: 'Financeiro' });
    fireEvent.mouseDown(aba);
    fireEvent.click(aba);

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Selecionar 1ª parcela' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar 2ª parcela' }));
    expect(screen.getByRole('button', { name: /Pedir documentos \(1\)/ })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Anexar no processo \(1\)/ }));
    const campo = await screen.findByLabelText('ID do processo no SUAP');
    expect(campo).toHaveValue('');
    expect(screen.getByRole('button', { name: /Anexar 1 parcela/ })).toBeDisabled();
    fireEvent.change(campo, { target: { value: '23035.000999/2026-11' } });
    expect(screen.getByRole('button', { name: /Anexar 1 parcela/ })).toBeDisabled();
    fireEvent.change(campo, { target: { value: 'https://suap.ifrn.edu.br/processo_eletronico/processo/1234567/' } });
    fireEvent.click(screen.getByRole('button', { name: /Anexar 1 parcela/ }));
    await waitFor(() => expect(servico.iniciarAnexacaoSuap).toHaveBeenCalledWith('p1', 'https://suap.ifrn.edu.br/processo_eletronico/processo/1234567/', ['c1']));
    await waitFor(() => expect(screen.queryByLabelText('ID do processo no SUAP')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Ver anexos' }));
    await waitFor(() => expect(servico.listarDocumentos).toHaveBeenCalledWith('c1'));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Documentos da 1ª parcela')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Gerar despacho \(2\)/ }));
    expect((await screen.findAllByText(/1ª e 2ª parcelas/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Ana Souza/).length).toBeGreaterThan(0);

  });
});
