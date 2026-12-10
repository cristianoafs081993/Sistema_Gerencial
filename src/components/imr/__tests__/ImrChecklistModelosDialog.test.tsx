import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ImrChecklistModelosDialog } from '@/components/imr/ImrChecklistModelosDialog';
import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import type { ImrChecklistModelo } from '@/lib/imrDocumentacao';

const listChecklistModelosMock = vi.fn();
const saveChecklistModeloMock = vi.fn();
const deleteChecklistModeloMock = vi.fn();

vi.mock('@/services/imrDocumentacaoService', () => ({
  imrDocumentacaoService: {
    listChecklistModelos: (...args: unknown[]) => listChecklistModelosMock(...args),
    saveChecklistModelo: (...args: unknown[]) => saveChecklistModeloMock(...args),
    deleteChecklistModelo: (...args: unknown[]) => deleteChecklistModeloMock(...args),
    listContratosApiParaConfig: vi.fn().mockResolvedValue([]),
    saveContratoConfig: vi.fn(),
  },
}));

const modeloPadrao: ImrChecklistModelo = {
  id: 'mod-1',
  org_id: 'org-1',
  campus_uasg: '158366',
  nome: 'Limpeza',
  padrao: true,
  itens: [
    {
      id: 'mi-2',
      modelo_id: 'mod-1',
      sort_order: 2,
      titulo: 'Folhas de Ponto',
      anexar_no_suap: false,
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Documentação Complementar',
      suap_assunto_template: '{documento} - {competencia}',
    },
    {
      id: 'mi-1',
      modelo_id: 'mod-1',
      sort_order: 1,
      titulo: 'Folha de Pagamento',
      anexar_no_suap: true,
      suap_tipo_conferencia: 'Cópia Simples',
      suap_tipo_documento: 'Folha de Pagamento',
      suap_assunto_template: 'Folha - {competencia}',
    },
  ],
};

describe('Modelos de checklist IMR', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    listChecklistModelosMock.mockResolvedValue([modeloPadrao]);
    saveChecklistModeloMock.mockResolvedValue(modeloPadrao);
  });

  it('copia documentos só dos checklists já criados, sem modelos prontos', async () => {
    render(<ImrChecklistModelosDialog open onOpenChange={vi.fn()} campusUasg="158366" />);

    fireEvent.click(await screen.findByRole('button', { name: /novo modelo/i }));
    expect(await screen.findByRole('combobox', { name: 'Copiar de checklist já criado' })).toBeInTheDocument();
    expect(screen.queryByText(/modelo pronto/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /modelos de checklist/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir modelo Limpeza' }));
    await screen.findByLabelText('Nome do documento 1');
    expect(screen.queryByRole('combobox', { name: 'Copiar de checklist já criado' })).not.toBeInTheDocument();
  });

  it('abre na lista de modelos; tocar no modelo mostra os documentos, e salvar volta para a lista', async () => {
    render(<ImrChecklistModelosDialog open onOpenChange={vi.fn()} campusUasg="158366" />);

    const abrir = await screen.findByRole('button', { name: 'Abrir modelo Limpeza' });
    expect(abrir).toHaveTextContent('Padrão');
    expect(abrir).toHaveTextContent('2 documentos');
    expect(screen.getByRole('button', { name: /novo modelo/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome do documento 1')).not.toBeInTheDocument();

    fireEvent.click(abrir);
    expect(await screen.findByLabelText('Nome do documento 1')).toHaveValue('Folha de Pagamento');
    expect(screen.getByLabelText('Nome do documento 2')).toHaveValue('Folhas de Ponto');
    expect(screen.getByLabelText('Nome do modelo *')).toHaveValue('Limpeza');
    expect(screen.getByRole('checkbox', { name: 'Usar como padrão' })).toBeChecked();

    fireEvent.click(screen.getAllByRole('button', { name: 'Remover linha' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /salvar modelo/i }));

    await waitFor(() => expect(saveChecklistModeloMock).toHaveBeenCalledTimes(1));
    const [input, items] = saveChecklistModeloMock.mock.calls[0];
    expect(input).toMatchObject({ id: 'mod-1', nome: 'Limpeza', padrao: true, campus_uasg: '158366' });
    expect(items.map((it: { titulo: string }) => it.titulo)).toEqual(['Folhas de Ponto']);
    expect(await screen.findByRole('button', { name: 'Abrir modelo Limpeza' })).toBeInTheDocument();
  });

  it('sem modelos salvos, começa um modelo padrão a partir do checklist pronto', async () => {
    listChecklistModelosMock.mockResolvedValue([]);
    render(<ImrChecklistModelosDialog open onOpenChange={vi.fn()} campusUasg="158366" />);

    expect(await screen.findByText('Nenhum modelo criado ainda.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /criar o primeiro modelo/i }));
    expect(await screen.findByLabelText('Nome do modelo *')).toHaveValue('Checklist padrão');
    expect(screen.getByRole('checkbox', { name: 'Usar como padrão' })).toBeChecked();
    expect(screen.getByLabelText('Nome do documento 1')).not.toHaveValue('');
  });

  it('ao configurar um contrato novo, o checklist já vem com o modelo padrão', async () => {
    render(<ImrContratoConfigDialog open onOpenChange={vi.fn()} campusUasg="158366" onSaved={vi.fn()} />);

    await waitFor(() => expect(screen.getByLabelText('Nome do documento 1')).toHaveValue('Folha de Pagamento'));
    expect(screen.getByLabelText('Nome do documento 2')).toHaveValue('Folhas de Ponto');
    expect(screen.queryByLabelText('Nome do documento 3')).not.toBeInTheDocument();
  });
});
