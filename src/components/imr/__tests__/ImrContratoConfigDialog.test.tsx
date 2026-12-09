import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import type { ImrContrato } from '@/lib/imrDocumentacao';

const listContratosApiParaConfigMock = vi.fn();
const saveContratoConfigMock = vi.fn();

const listChecklistModelosMock = vi.fn().mockResolvedValue([]);

vi.mock('@/services/imrDocumentacaoService', () => ({
  imrDocumentacaoService: {
    listChecklistModelos: (...args: unknown[]) => listChecklistModelosMock(...args),
    listContratosApiParaConfig: (...args: unknown[]) => listContratosApiParaConfigMock(...args),
    saveContratoConfig: (...args: unknown[]) => saveContratoConfigMock(...args),
  },
}));

const sampleEditingContrato: ImrContrato = {
  id: 'cfg-1',
  org_id: 'org-1',
  campus_uasg: '158366',
  contrato_api_id: null,
  contrato_numero: '05/2026',
  objeto: 'Serviço continuado com DEMO',
  fornecedor_nome: 'Alpha Serviços Ltda',
  fornecedor_cnpj: '12345678000190',
  fornecedor_cpfs_autorizados: [],
  preposto_nome: 'João Preposto',
  preposto_email: 'joao@alpha.com.br',
  dia_vencimento_mensal: 5,
  suap_processo_padrao: '23035.000123.2026-00',
  suap_processo_id_padrao: '498930',
  ativo: true,
  itens: [
    {
      id: 'item-1',
      imr_contrato_id: 'cfg-1',
      sort_order: 1,
      titulo: 'Folha de Pagamento Analítica',
      instrucoes: '',
      formatos_aceitos: 'ambos',
      obrigatorio: true,
      anexar_no_suap: true,
      planilha_acao_suap: 'converter_pdf',
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Folha de Pagamento',
      suap_assunto_template: 'Folha de Pagamento - {competencia}',
      ativo: true,
    },
    {
      id: 'item-2',
      imr_contrato_id: 'cfg-1',
      sort_order: 2,
      titulo: 'Guia FGTS Digital',
      instrucoes: '',
      formatos_aceitos: 'ambos',
      obrigatorio: true,
      anexar_no_suap: true,
      planilha_acao_suap: 'converter_pdf',
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Comprovante',
      suap_assunto_template: 'FGTS - {competencia}',
      ativo: true,
    },
  ],
};

describe('ImrContratoConfigDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    listContratosApiParaConfigMock.mockResolvedValue([]);
    saveContratoConfigMock.mockResolvedValue(sampleEditingContrato);
  });

  it('renderiza o checklist em linhas de tabela (e não em cards) com reordenação, adição, remoção e dados do SUAP atrás da engrenagem', async () => {
    render(
      <ImrContratoConfigDialog
        open
        onOpenChange={vi.fn()}
        campusUasg="158366"
        editingContrato={sampleEditingContrato}
        onSaved={vi.fn()}
      />,
    );

    await waitFor(() => expect(listContratosApiParaConfigMock).toHaveBeenCalledWith('158366'));

    const table = screen.getByRole('table');
    expect(screen.queryByText('Linha #1')).not.toBeInTheDocument();

    const getBodyRows = () =>
      within(table)
        .getAllByRole('row')
        .slice(1)
        .filter((row) => !row.hasAttribute('data-suap-panel'));
    expect(getBodyRows()).toHaveLength(2);

    expect(within(getBodyRows()[0]).getByLabelText('Nome do documento 1')).toHaveValue(
      'Folha de Pagamento Analítica',
    );
    expect(within(getBodyRows()[1]).getByLabelText('Nome do documento 2')).toHaveValue('Guia FGTS Digital');

    // Campos do SUAP ficam escondidos atrás da engrenagem de cada linha
    expect(screen.queryByLabelText('Tipo de documento SUAP da linha 1')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Assunto no SUAP da linha 1')).not.toBeInTheDocument();

    const gear = within(getBodyRows()[0]).getByRole('button', { name: 'Configurar SUAP da linha 1' });
    expect(gear).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(gear);
    expect(gear).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Tipo de documento SUAP da linha 1')).toHaveValue('Folha de Pagamento');
    expect(screen.getByLabelText('Assunto no SUAP da linha 1')).toHaveValue('Folha de Pagamento - {competencia}');

    // Desmarcar SUAP na linha 1 desabilita os campos de metadados SUAP daquela linha
    fireEvent.click(screen.getByRole('checkbox', { name: 'Anexar automaticamente no SUAP na linha 1' }));
    expect(screen.getByLabelText('Tipo de documento SUAP da linha 1')).toBeDisabled();
    expect(screen.getByLabelText('Assunto no SUAP da linha 1')).toBeDisabled();

    // Fechar a engrenagem esconde o painel de novo
    fireEvent.click(gear);
    expect(screen.queryByLabelText('Tipo de documento SUAP da linha 1')).not.toBeInTheDocument();

    // Mover linha 2 para cima
    fireEvent.click(within(getBodyRows()[1]).getByRole('button', { name: 'Mover para cima' }));
    expect(within(getBodyRows()[0]).getByLabelText('Nome do documento 1')).toHaveValue('Guia FGTS Digital');
    expect(within(getBodyRows()[1]).getByLabelText('Nome do documento 2')).toHaveValue(
      'Folha de Pagamento Analítica',
    );

    // Adicionar linha
    fireEvent.click(screen.getByRole('button', { name: /adicionar linha/i }));
    expect(getBodyRows()).toHaveLength(3);
    // A linha nova já abre com o painel do SUAP visível
    expect(screen.getByLabelText('Tipo de documento SUAP da linha 3')).toBeInTheDocument();

    // Remover linha adicionada
    fireEvent.click(within(getBodyRows()[2]).getByRole('button', { name: 'Remover linha' }));
    expect(getBodyRows()).toHaveLength(2);
  });
});
