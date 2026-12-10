import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ImrContratoDetalhePage from '@/pages/ImrContratoDetalhe';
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

const getContratoImrDetalheMock = vi.fn();

const listChecklistModelosMock = vi.fn().mockResolvedValue([]);

vi.mock('@/services/imrDocumentacaoService', () => ({
  imrDocumentacaoService: {
    listChecklistModelos: (...args: unknown[]) => listChecklistModelosMock(...args),
    getContratoImrDetalhe: (...args: unknown[]) => getContratoImrDetalheMock(...args),
    listContratosApiParaConfig: vi.fn().mockResolvedValue([]),
    saveContratoConfig: vi.fn(),
    openCompetencia: vi.fn(),
    deleteContratoConfig: vi.fn(),
  },
}));

const sampleContrato: ImrContrato = {
  id: 'cfg-1',
  org_id: 'org-1',
  campus_uasg: '158366',
  contrato_api_id: 'api-1',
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
  fornecedor_cpfs_autorizados: ['09897562460'],
  itens: [
    {
      id: 'item-1',
      imr_contrato_id: 'cfg-1',
      sort_order: 1,
      titulo: 'Folha de Pagamento',
      instrucoes: '',
      formatos_aceitos: 'ambos',
      obrigatorio: true,
      anexar_no_suap: true,
      planilha_acao_suap: 'converter_pdf',
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Folha de Pagamento',
      suap_assunto_template: 'Folha - {competencia}',
      ativo: true,
    },
  ],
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

const competenciaNov: ImrCompetencia = {
  id: 'comp-nov',
  org_id: 'org-1',
  campus_uasg: '158366',
  imr_contrato_id: 'cfg-1',
  ano: 2026,
  mes: 11,
  prazo_entrega: '2026-12-05',
  status: 'anexado_suap',
  suap_processo_numero: '',
  suap_processo_id: '',
  access_token_hash: null,
  token_expires_at: null,
  token_revoked_at: null,
  require_cnpj_check: true,
  submitted_at: null,
  submitted_by_name: null,
  submitted_by_email: null,
  submission_protocol: null,
  observacoes_fiscais: '',
  documentos: [],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/imr-documentacao/contrato/cfg-1']}>
      <Routes>
        <Route path="/imr-documentacao/contrato/:imrContratoId" element={<ImrContratoDetalhePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ImrContratoDetalhePage (/imr-documentacao/contrato/:id)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    getContratoImrDetalheMock.mockResolvedValue({ contrato: sampleContrato, competencias: [competenciaNov] });
  });

  it('mostra os dados do contrato só para leitura, as medições e o checklist', async () => {
    renderPage();

    expect(await screen.findByText('Serviço de Limpeza e Conservação')).toBeInTheDocument();
    expect(screen.queryByText(/Vêm do Contratos\.gov\.br/)).not.toBeInTheDocument();
    expect(screen.queryByText('Acesso pelo SUAP')).not.toBeInTheDocument();
    expect(screen.queryByText('ID do processo no SUAP')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tirar contrato/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Documentação IMR' })).toHaveAttribute('href', '/imr-documentacao');
    expect(screen.getByText(/Sem processo SUAP/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Mês da medição')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Ano da medição')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Ver|Abrir) medição de \d{2}\/\d{4}$/ })).not.toBeInTheDocument();
    expect(getContratoImrDetalheMock).toHaveBeenCalledWith('cfg-1');
    expect(screen.getByText('12.345.678/0001-90')).toBeInTheDocument();
    expect(screen.queryByText('João Preposto')).not.toBeInTheDocument();
    expect(screen.queryByText(/dia limite/i)).not.toBeInTheDocument();
    const headings = screen.getAllByText(/^(Checklist de documentos|Medições \(\d+\))$/).map((el) => el.textContent);
    expect(headings).toEqual(['Checklist de documentos', 'Medições (1)']);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    expect(screen.getByText('Medições (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir medição de Novembro/2026' }));
    expect(mockNavigate).toHaveBeenCalledWith('/imr-documentacao/comp-nov');

    expect(screen.getByText('Checklist de documentos')).toBeInTheDocument();
    expect(screen.queryByText(/O que o fornecedor envia todo mês/)).not.toBeInTheDocument();
    expect(screen.getByText('Folha de Pagamento')).toBeInTheDocument();
  });

  it('abre o editor só com o checklist, sem os campos que vêm da API', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /editar checklist/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Checklist de documentos · Contrato 15/2025')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/número do contrato/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/razão social/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/cnpj do fornecedor/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/e-mail do preposto/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/objeto resumido/i)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Nome do documento 1')).toHaveValue('Folha de Pagamento');
    expect(within(dialog).queryByLabelText(/dia limite/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/preposto/i)).not.toBeInTheDocument();
  });
});
