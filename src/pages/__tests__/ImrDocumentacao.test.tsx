import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ImrDocumentacaoPage from '@/pages/ImrDocumentacao';
import type { ImrCompetencia, ImrContrato } from '@/lib/imrDocumentacao';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'fiscal@ifrn.edu.br' },
    userCampus: { codigo: '158366', sigla: 'CN', nome: 'Campus Currais Novos' },
  }),
}));

const listCompetenciasMock = vi.fn<() => Promise<ImrCompetencia[]>>();
const listContratosConfigMock = vi.fn<() => Promise<ImrContrato[]>>();
const openCompetenciasForAllActiveContractsMock = vi.fn();

vi.mock('@/services/imrDocumentacaoService', () => ({
  imrDocumentacaoService: {
    listCompetencias: (...args: unknown[]) => listCompetenciasMock(...(args as [])),
    listContratosConfig: (...args: unknown[]) => listContratosConfigMock(...(args as [])),
    openCompetenciasForAllActiveContracts: (...args: unknown[]) => openCompetenciasForAllActiveContractsMock(...args),
    listContratosApiCandidates: vi.fn().mockResolvedValue([]),
    listPrepostosForContratoApi: vi.fn().mockResolvedValue([]),
    deleteContratoConfig: vi.fn().mockResolvedValue(undefined),
  },
}));

const sampleContrato: ImrContrato = {
  id: 'cfg-1',
  org_id: 'org-1',
  campus_uasg: '158366',
  contrato_api_id: null,
  contrato_numero: '15/2025',
  objeto: 'Serviço de Limpeza e Conservação',
  fornecedor_nome: 'Alpha Serviços Ltda',
  fornecedor_cnpj: '12345678000190',
  preposto_nome: 'João Preposto',
  preposto_email: 'joao@alpha.com.br',
  dia_vencimento_mensal: 5,
  suap_processo_padrao: '23035.002988.2026-97',
  suap_processo_id_padrao: '498930',
  ativo: true,
  itens: [],
};

const sampleCompetencia: ImrCompetencia = {
  id: 'comp-1',
  org_id: 'org-1',
  campus_uasg: '158366',
  imr_contrato_id: 'cfg-1',
  ano: 2026,
  mes: 12,
  prazo_entrega: '2027-01-05',
  status: 'em_conferencia',
  suap_processo_numero: '23035.002988.2026-97',
  suap_processo_id: '498930',
  access_token_hash: 'hash-abc',
  token_expires_at: '2027-01-15T00:00:00Z',
  token_revoked_at: null,
  require_cnpj_check: true,
  submitted_at: '2026-12-03T10:00:00Z',
  submitted_by_name: 'João Preposto',
  submitted_by_email: 'joao@alpha.com.br',
  submission_protocol: 'IMR-202612-ABC123',
  observacoes_fiscais: '',
  contrato: sampleContrato,
  documentos: [
    {
      id: 'doc-1',
      competencia_id: 'comp-1',
      item_padrao_id: null,
      sort_order: 1,
      titulo: 'Folha de Pagamento',
      instrucoes: '',
      formatos_aceitos: 'pdf',
      obrigatorio: true,
      anexar_no_suap: true,
      planilha_acao_suap: 'converter_pdf',
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Folha de Pagamento',
      suap_assunto: 'Folha - 12/2026',
      file_name: 'folha.pdf',
      mime_type: 'application/pdf',
      byte_size: 2048,
      storage_path: 'org/comp/doc/folha.pdf',
      sha256: null,
      version_number: 1,
      uploaded_at: '2026-12-03T10:00:00Z',
      uploaded_by_name: 'João Preposto',
      uploaded_by_email: 'joao@alpha.com.br',
      suap_pdf_storage_path: null,
      suap_pdf_file_name: null,
      suap_pdf_byte_size: null,
      review_status: 'enviado',
      review_note: null,
      reviewed_by: null,
      reviewed_by_email: null,
      reviewed_at: null,
      suap_upload_status: 'pendente',
      suap_uploaded_at: null,
      suap_uploaded_by: null,
      suap_document_id: null,
      suap_upload_error: null,
    },
  ],
};

describe('ImrDocumentacaoPage (/imr-documentacao)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCompetenciasMock.mockResolvedValue([sampleCompetencia]);
    listContratosConfigMock.mockResolvedValue([sampleContrato]);
  });

  it('renderiza competências mensais, KPIs e navega para conferência ao clicar em Conferir', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Documentação IMR')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /medições do mês/i }));
    expect(screen.getAllByText(/Contrato 15\/2025/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Alpha Serviços Ltda/i).length).toBeGreaterThan(0);

    const conferirButtons = screen.getAllByRole('button', { name: /conferir/i });
    fireEvent.click(conferirButtons[0]);

    expect(mockNavigate).toHaveBeenCalledWith('/imr-documentacao/comp-1');
    expect(screen.getByRole('link', { name: 'Portal Fornecedor (SUAP)' })).toHaveAttribute('target', '_blank');
  });

  it('abre em Contratos, a primeira aba, com Medições em segundo', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    await screen.findByText('Documentação IMR');

    const tabs = within(screen.getByRole('group', { name: 'Visões do módulo IMR' })).getAllByRole('button');
    expect(tabs[0]).toHaveTextContent(/contratos/i);
    expect(tabs[0]).toHaveAttribute('aria-pressed', 'true');
    expect(tabs[1]).toHaveTextContent(/medições/i);
    expect(tabs[1]).not.toHaveTextContent(/entregas/i);

    await waitFor(() => {
      expect(screen.getByText('Contratos habilitados para coleta IMR')).toBeInTheDocument();
      expect(screen.getAllByText(/joao@alpha\.com\.br/i).length).toBeGreaterThan(0);
    });
  });
});

describe('ImrDocumentacaoPage no celular', () => {
  const originalWidth = window.innerWidth;

  beforeEach(() => {
    vi.clearAllMocks();
    listCompetenciasMock.mockResolvedValue([{ ...sampleCompetencia, status: 'pronto_suap' }]);
    listContratosConfigMock.mockResolvedValue([sampleContrato]);
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 360 });
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
  });

  it('mostra em cards as medições contadas nos filtros de situação', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /medições/i }));
    await waitFor(() => expect(screen.getAllByTestId('mobile-data-card')).toHaveLength(1));
    expect(screen.getByText('Contrato 15/2025')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Prontas para SUAP (1)' }));
    expect(screen.getAllByTestId('mobile-data-card')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Anexadas no SUAP (0)' }));
    expect(screen.queryByTestId('mobile-data-card')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhuma medição encontrada para esta competência e filtros.')).toBeInTheDocument();
  });

  it('abre o Portal Fornecedor na mesma janela, sem nova aba', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    const portal = await screen.findByRole('link', { name: 'Portal Fornecedor (SUAP)' });
    expect(portal).toHaveAttribute('href', '/portal-fornecedor');
    expect(portal).not.toHaveAttribute('target');
  });
});
