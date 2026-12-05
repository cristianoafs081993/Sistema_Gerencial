import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PortalFornecedorSuapPage from '@/pages/PortalFornecedorSuap';
import type { SupplierSuapDashboardResponse } from '@/services/imrPortalFornecedorService';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const startSuapLoginMock = vi.fn();
const listMyCompetenciasMock = vi.fn<() => Promise<SupplierSuapDashboardResponse>>();
const loadSavedSupplierSessionMock = vi.fn<() => string | undefined>();
const clearSupplierSessionMock = vi.fn();

vi.mock('@/services/imrPortalFornecedorService', () => ({
  loadSavedSupplierSession: () => loadSavedSupplierSessionMock(),
  clearSupplierSession: () => clearSupplierSessionMock(),
  imrPortalFornecedorService: {
    startSuapLogin: (...args: unknown[]) => startSuapLoginMock(...args),
    listMyCompetencias: () => listMyCompetenciasMock(),
  },
}));

describe('PortalFornecedorSuapPage (/portal-fornecedor)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSavedSupplierSessionMock.mockReturnValue(undefined);
  });

  it('exibe tela de login com botão Entrar com SUAP quando não há sessão salva', () => {
    render(
      <MemoryRouter>
        <PortalFornecedorSuapPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Envio Mensal de Documentação')).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: /entrar com suap/i });
    fireEvent.click(btn);
    expect(startSuapLoginMock).toHaveBeenCalledTimes(1);
  });

  it('lista contratos e competências do fornecedor autenticado pelo SUAP e navega para a entrega', async () => {
    loadSavedSupplierSessionMock.mockReturnValue('signed-supplier-session');
    listMyCompetenciasMock.mockResolvedValueOnce({
      supplier: {
        nome: 'Cristiano Teste',
        email: 'cristiano@ifrn.edu.br',
        matricula: '3128880',
        cpfMasked: '***.975.624-**',
      },
      contratos: [
        {
          id: 'cfg-1',
          contratoNumero: '15/2025',
          objeto: 'Serviços de Limpeza',
          fornecedorNome: 'Alpha Serviços Ltda',
          fornecedorCnpjMasked: '12.***.***/0001-**',
          orgNome: 'IFRN - Campus Currais Novos',
          campusUasg: '158366',
          diaVencimentoMensal: 5,
        },
      ],
      competencias: [
        {
          competenciaId: 'comp-1',
          contratoId: 'cfg-1',
          contratoNumero: '15/2025',
          objeto: 'Serviços de Limpeza',
          fornecedorNome: 'Alpha Serviços Ltda',
          orgNome: 'IFRN - Campus Currais Novos',
          ano: 2026,
          mes: 12,
          prazoEntrega: '2027-01-05',
          status: 'aguardando_fornecedor',
          submittedAt: null,
          submissionProtocol: null,
          totalDocs: 4,
          uploadedDocs: 1,
          approvedDocs: 0,
          rejectedDocs: 0,
        },
      ],
    });

    render(
      <MemoryRouter>
        <PortalFornecedorSuapPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Olá, Cristiano Teste/i)).toBeInTheDocument();
    expect(screen.getByText(/Contrato 15\/2025 — Dezembro\/2026/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /enviar documentos/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/portal-fornecedor/imr/competencia/comp-1');
  });

  it('mostra "Voltar ao SIAGES" só quando o portal foi aberto de dentro do app', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={[{ pathname: '/portal-fornecedor', state: { voltarPara: '/imr-documentacao' } }]}>
        <PortalFornecedorSuapPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /voltar ao siages/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/imr-documentacao');
    unmount();

    render(
      <MemoryRouter initialEntries={[{ pathname: '/portal-fornecedor', state: { voltarPara: '//evil.example' } }]}>
        <PortalFornecedorSuapPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /voltar ao siages/i })).not.toBeInTheDocument();
  });
});
