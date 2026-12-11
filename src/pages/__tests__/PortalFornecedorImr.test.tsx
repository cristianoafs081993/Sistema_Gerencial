import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PortalFornecedorImrPage from '@/pages/PortalFornecedorImr';
import type { PortalFornecedorResponse } from '@/services/imrPortalFornecedorService';

const getPortalMock = vi.fn<(token: string) => Promise<PortalFornecedorResponse>>();
const verifyAccessMock = vi.fn();
const uploadDocumentMock = vi.fn();
const finalizeSubmissionMock = vi.fn();
const markSentInOtherMock = vi.fn();
const toastErrorMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: (...args: unknown[]) => toastSuccessMock(...args),
  },
}));

vi.mock('@/services/imrPortalFornecedorService', () => ({
  imrPortalFornecedorService: {
    getPortal: (token: string) => getPortalMock(token),
    verifyAccess: (...args: unknown[]) => verifyAccessMock(...args),
    uploadDocument: (...args: unknown[]) => uploadDocumentMock(...args),
    finalizeSubmission: (...args: unknown[]) => finalizeSubmissionMock(...args),
    markSentInOther: (...args: unknown[]) => markSentInOtherMock(...args),
    getDownloadUrl: vi.fn(),
  },
}));

const baseUnverifiedPortal: PortalFornecedorResponse = {
  verified: false,
  requiresCnpjVerification: true,
  portal: {
    competenciaId: 'comp-1',
    ano: 2026,
    mes: 12,
    prazoEntrega: '2027-01-05',
    status: 'aguardando_fornecedor',
    contratoNumero: '15/2025',
    objeto: 'Serviço de Limpeza',
    fornecedorNome: 'Alpha Serviços Ltda',
    fornecedorCnpjMasked: '12.***.***/0001-**',
    orgNome: 'IFRN - Campus Currais Novos',
    campusUasg: '158366',
    submittedAt: null,
    submittedByName: null,
    submissionProtocol: null,
  },
  documentos: [
    {
      id: 'doc-1',
      sort_order: 1,
      titulo: 'Folha de Pagamento Analítica',
      instrucoes: 'Enviar folha em PDF.',
      formatos_aceitos: 'pdf',
      obrigatorio: true,
      file_name: null,
      mime_type: null,
      byte_size: null,
      version_number: 0,
      uploaded_at: null,
      uploaded_by_name: null,
      review_status: 'pendente',
      review_note: null,
    },
  ],
};

function renderPortal(token = 'tok-valid-123') {
  return render(
    <MemoryRouter initialEntries={[`/portal-fornecedor/imr/${token}`]}>
      <Routes>
        <Route path="/portal-fornecedor/imr/:token" element={<PortalFornecedorImrPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PortalFornecedorImrPage (/portal-fornecedor/imr/:token)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe tela de verificação de CNPJ antes de liberar os uploads', async () => {
    getPortalMock.mockResolvedValueOnce(baseUnverifiedPortal);

    renderPortal();

    expect(await screen.findByText(/Contrato 15\/2025/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CNPJ da empresa contratada/i)).toBeInTheDocument();
  });

  it('verifica CNPJ e exibe o checklist com motivo de rejeição', async () => {
    const verifiedPortal: PortalFornecedorResponse = {
      ...baseUnverifiedPortal,
      verified: true,
      sender: { name: 'João Preposto', email: 'joao@alpha.com.br' },
      documentos: [
        {
          ...baseUnverifiedPortal.documentos[0],
          file_name: 'folha.pdf',
          mime_type: 'application/pdf',
          byte_size: 4096,
          version_number: 1,
          uploaded_at: '2026-12-03T11:00:00Z',
          uploaded_by_name: 'João Preposto',
          review_status: 'rejeitado',
          review_note: 'Documento sem assinatura do contador.',
        },
      ],
    };

    getPortalMock.mockResolvedValueOnce(baseUnverifiedPortal);
    verifyAccessMock.mockResolvedValueOnce(verifiedPortal);

    renderPortal();

    await screen.findByLabelText(/CNPJ da empresa contratada/i);

    fireEvent.change(screen.getByLabelText(/CNPJ da empresa contratada/i), { target: { value: '12345678000190' } });
    fireEvent.change(screen.getByLabelText(/Seu nome completo/i), { target: { value: 'João Preposto' } });
    fireEvent.change(screen.getByLabelText(/Seu e-mail/i), { target: { value: 'joao@alpha.com.br' } });

    const submitBtn = screen.getByRole('button', { name: /acessar checklist de envio/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(verifyAccessMock).toHaveBeenCalledWith({
        token: 'tok-valid-123',
        cnpj: '12345678000190',
        senderName: 'João Preposto',
        senderEmail: 'joao@alpha.com.br',
      });
    });

    expect(await screen.findByText('Folha de Pagamento Analítica')).toBeInTheDocument();
    expect(screen.getByText(/Documento sem assinatura do contador/i)).toBeInTheDocument();
    expect(screen.queryByText('Enviar folha em PDF.')).not.toBeInTheDocument();
  });

  it('exibe mensagem de erro amigável quando o link expirou ou foi revogado', async () => {
    getPortalMock.mockRejectedValueOnce(new Error('Este link foi revogado pelo fiscal do contrato.'));

    renderPortal('tok-revoked');

    expect(await screen.findByText(/Este link foi revogado pelo fiscal do contrato/i)).toBeInTheDocument();
  });

  it('não mostra rótulo de obrigatório e avisa os itens faltando ao concluir', async () => {
    const portal: PortalFornecedorResponse = {
      ...baseUnverifiedPortal,
      verified: true,
      requiresCnpjVerification: false,
      sender: { name: 'João Preposto', email: 'joao@alpha.com.br' },
      documentos: [
        { ...baseUnverifiedPortal.documentos[0] },
        {
          ...baseUnverifiedPortal.documentos[0],
          id: 'doc-2',
          sort_order: 2,
          titulo: 'Comprovante de FGTS',
          file_name: 'fgts.pdf',
          mime_type: 'application/pdf',
          byte_size: 2048,
          version_number: 1,
          review_status: 'enviado',
        },
      ],
    };
    getPortalMock.mockResolvedValueOnce(portal);

    renderPortal();

    expect(await screen.findByText('Folha de Pagamento Analítica')).toBeInTheDocument();
    expect(screen.queryByText('Obrigatório')).not.toBeInTheDocument();
    expect(screen.queryByText('Opcional')).not.toBeInTheDocument();
    expect(screen.getByText(/Progresso: 1 de 2 itens enviados/i)).toBeInTheDocument();

    const finalizeBtn = screen.getByRole('button', { name: /concluir envio para conferência/i });
    expect(finalizeBtn).toBeEnabled();
    fireEvent.click(finalizeBtn);

    expect(toastErrorMock).toHaveBeenCalledWith(
      'Falta enviar 1 item: Folha de Pagamento Analítica.',
      expect.objectContaining({ description: expect.stringMatching(/Já enviei em outro item/) }),
    );
    expect(finalizeSubmissionMock).not.toHaveBeenCalled();
  });

  it('marca o checkbox Já enviei em outro item vinculando direto quando há 1 opção e desfaz ao desmarcar', async () => {
    const enviado = {
      ...baseUnverifiedPortal.documentos[0],
      id: 'doc-2',
      sort_order: 2,
      titulo: 'Comprovante de FGTS',
      file_name: 'fgts.pdf',
      mime_type: 'application/pdf',
      byte_size: 2048,
      version_number: 1,
      review_status: 'enviado' as const,
    };
    const portal: PortalFornecedorResponse = {
      ...baseUnverifiedPortal,
      verified: true,
      requiresCnpjVerification: false,
      sender: { name: 'João Preposto', email: 'joao@alpha.com.br' },
      documentos: [{ ...baseUnverifiedPortal.documentos[0] }, enviado],
    };
    getPortalMock.mockResolvedValueOnce(portal);
    markSentInOtherMock
      .mockResolvedValueOnce({
        status: 'em_conferencia',
        documento: {
          ...baseUnverifiedPortal.documentos[0],
          review_status: 'enviado',
          enviado_em_documento_id: 'doc-2',
        },
      })
      .mockResolvedValueOnce({
        status: 'aguardando_fornecedor',
        documento: {
          ...baseUnverifiedPortal.documentos[0],
          review_status: 'pendente',
          enviado_em_documento_id: null,
        },
      });

    renderPortal();

    const checkbox = await screen.findByRole('checkbox', { name: /já enviei em outro item/i });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(markSentInOtherMock).toHaveBeenCalledWith(
        expect.objectContaining({ token: 'tok-valid-123', documentoId: 'doc-1', enviadoEmDocumentoId: 'doc-2' }),
      );
    });
    expect(await screen.findByText(/Enviado junto com/i)).toBeInTheDocument();
    expect(screen.getByText(/#2 Comprovante de FGTS/i)).toBeInTheDocument();
    expect(screen.getByText(/Progresso: 2 de 2 itens enviados/i)).toBeInTheDocument();
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(markSentInOtherMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ token: 'tok-valid-123', documentoId: 'doc-1', enviadoEmDocumentoId: null }),
      );
    });
    expect(await screen.findByText(/Progresso: 1 de 2 itens enviados/i)).toBeInTheDocument();
    expect(checkbox).not.toBeChecked();
  });

  it('abre seletor de item ao marcar o checkbox quando existem 2 ou mais itens já enviados', async () => {
    const enviadoFgts = {
      ...baseUnverifiedPortal.documentos[0],
      id: 'doc-2',
      sort_order: 2,
      titulo: 'Comprovante de FGTS',
      file_name: 'fgts.pdf',
      mime_type: 'application/pdf',
      byte_size: 2048,
      version_number: 1,
      review_status: 'enviado' as const,
    };
    const enviadoInss = {
      ...baseUnverifiedPortal.documentos[0],
      id: 'doc-3',
      sort_order: 3,
      titulo: 'Guia de INSS',
      file_name: 'inss.pdf',
      mime_type: 'application/pdf',
      byte_size: 1024,
      version_number: 1,
      review_status: 'enviado' as const,
    };
    const portal: PortalFornecedorResponse = {
      ...baseUnverifiedPortal,
      verified: true,
      requiresCnpjVerification: false,
      sender: { name: 'João Preposto', email: 'joao@alpha.com.br' },
      documentos: [{ ...baseUnverifiedPortal.documentos[0] }, enviadoFgts, enviadoInss],
    };
    getPortalMock.mockResolvedValueOnce(portal);
    markSentInOtherMock.mockResolvedValueOnce({
      status: 'em_conferencia',
      documento: {
        ...baseUnverifiedPortal.documentos[0],
        review_status: 'enviado',
        enviado_em_documento_id: 'doc-3',
      },
    });

    renderPortal();

    const checkboxes = await screen.findAllByRole('checkbox', { name: /já enviei em outro item/i });
    fireEvent.click(checkboxes[0]);

    expect(markSentInOtherMock).not.toHaveBeenCalled();
    expect(await screen.findByRole('option', { name: /#2 Comprovante de FGTS/i })).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('option', { name: /#3 Guia de INSS/i }));

    await waitFor(() => {
      expect(markSentInOtherMock).toHaveBeenCalledWith(
        expect.objectContaining({ token: 'tok-valid-123', documentoId: 'doc-1', enviadoEmDocumentoId: 'doc-3' }),
      );
    });
    expect(await screen.findByRole('combobox', { name: /Item que contém o arquivo de Folha de Pagamento Analítica/i })).toBeInTheDocument();
    expect(screen.getByText(/Progresso: 3 de 3 itens enviados/i)).toBeInTheDocument();
  });
});
