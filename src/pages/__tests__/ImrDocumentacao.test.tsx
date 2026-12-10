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
const openCompetenciasEmLoteMock = vi.fn();

const listChecklistModelosMock = vi.fn().mockResolvedValue([]);

vi.mock('@/services/imrDocumentacaoService', () => ({
  imrDocumentacaoService: {
    listChecklistModelos: (...args: unknown[]) => listChecklistModelosMock(...args),
    listCompetencias: (...args: unknown[]) => listCompetenciasMock(...(args as [])),
    listContratosConfig: (...args: unknown[]) => listContratosConfigMock(...(args as [])),
    openCompetenciasForAllActiveContracts: (...args: unknown[]) => openCompetenciasForAllActiveContractsMock(...args),
    openCompetenciasEmLote: (...args: unknown[]) => openCompetenciasEmLoteMock(...args),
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

  it('lista só os contratos, sem seletor Contratos/Medições, só com número e fornecedor em cada linha', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Documentação IMR')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Visões do módulo IMR' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /medições do mês/i })).not.toBeInTheDocument();

    const row = (await screen.findByText('Contrato 15/2025')).closest('tr');
    expect(screen.queryByText('Contratos na Documentação IMR')).not.toBeInTheDocument();
    expect(screen.queryByText('Toque num contrato para ver os dados, as medições e o checklist.')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Mês de competência' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Ano de competência' })).not.toBeInTheDocument();
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).queryByText('Em conferência')).not.toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText('Ativo')).not.toBeInTheDocument();
    expect(screen.queryByText(/joao@alpha\.com\.br/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Portal Fornecedor (SUAP)' })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('button', { name: 'Modelos de checklist' })).toHaveTextContent('Modelos de checklist');
  });

  it('abre a tela do contrato ao clicar na linha', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText('Contrato 15/2025'));
    expect(mockNavigate).toHaveBeenCalledWith('/imr-documentacao/contrato/cfg-1');
  });

  it('"Abrir mês" mostra seletor de mês/ano no diálogo e deixa escolher quais contratos terão a medição aberta', async () => {
    const outro: ImrContrato = { ...sampleContrato, id: 'cfg-2', contrato_numero: '20/2026', fornecedor_nome: 'Beta Ltda' };
    listCompetenciasMock.mockResolvedValue([]);
    listContratosConfigMock.mockResolvedValue([sampleContrato, outro]);
    openCompetenciasEmLoteMock.mockResolvedValue({ created: [{}], skippedCount: 0 });

    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /^abrir mês$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox', { name: 'Mês de competência' })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Ano de competência' })).toBeInTheDocument();
    expect(openCompetenciasEmLoteMock).not.toHaveBeenCalled();

    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Contrato 15/2025' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abrir 1 contrato' }));

    await waitFor(() =>
      expect(openCompetenciasEmLoteMock).toHaveBeenCalledWith(expect.objectContaining({ imrContratoIds: ['cfg-2'] })),
    );
  });

  it('permite clicar em "Abrir mês" mesmo quando o mês atual já tem medição aberta para escolher outro mês', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    const openBtn = await screen.findByRole('button', { name: /^abrir mês$/i });
    expect(openBtn).toBeEnabled();
    fireEvent.click(openBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox', { name: 'Mês de competência' })).toBeInTheDocument();
    expect(await within(dialog).findByText(/todos os contratos ativos já têm medição aberta/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /abrir 0 contratos/i })).toBeDisabled();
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

  it('mostra os contratos em cards e abre a tela do contrato ao tocar', async () => {
    render(
      <MemoryRouter>
        <ImrDocumentacaoPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getAllByTestId('mobile-data-card')).toHaveLength(1));
    const card = screen.getByTestId('mobile-data-card');
    expect(within(card).getByText('Contrato 15/2025')).toBeInTheDocument();
    expect(within(card).queryByText('Pronta para SUAP')).not.toBeInTheDocument();
    expect(within(card).queryByText('Ativo')).not.toBeInTheDocument();
    expect(within(card).queryByText(/itens/)).not.toBeInTheDocument();

    fireEvent.click(card);
    expect(mockNavigate).toHaveBeenCalledWith('/imr-documentacao/contrato/cfg-1');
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
