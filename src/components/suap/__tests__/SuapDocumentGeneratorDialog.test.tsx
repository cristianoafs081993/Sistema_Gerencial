import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';

import { SuapDocumentGeneratorDialog } from '@/components/suap/SuapDocumentGeneratorDialog';
import { buildResolvedContextFromSuapProcess } from '@/lib/documentGeneration';
import { createDispatchQueue, createStandaloneDispatchQueue, type DispatchQueueState } from '@/lib/suapDispatchGeneration';
import { buildSuapCloneUrl } from '@/lib/suapCloneAutomation';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import type { SuapProcesso } from '@/types';

const dataContextValue = { empenhos: [], contratos: [], contratosEmpenhos: [] };

vi.mock('@/contexts/DataContext', () => ({
  useData: () => dataContextValue,
}));vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock('@/lib/documentGeneration', () => ({
  inferDespachoFinalidade: vi.fn(() => 'servico'),
  buildResolvedContextFromSuapProcess: vi.fn(async (processo: SuapProcesso) => ({
    processo: processo.numProcesso,
    favorecido: processo.beneficiario,
    documentoFavorecido: processo.cpfCnpj,
    tipoPessoa: 'PJ',
    valor: 1250,
    objeto: processo.assunto,
    fields: [],
    missingRequiredFields: [],
    warnings: [],
    matchedFrom: ['Espelho SUAP'],
  })),
  buildDespachoLiquidacaoHtml: vi.fn((context: { favorecido?: string }) => `<p>Despacho para ${context.favorecido || '[favorecido]'}</p>`),
}));

vi.mock('@/components/Editor/RichTextEditor', () => ({
  default: ({ content, contentClassName, toolbarRight, onChange }: { content: string; contentClassName?: string; toolbarRight?: ReactNode; onChange: (html: string) => void }) => (
    <div>
      {toolbarRight ? <div data-testid="toolbar-right">{toolbarRight}</div> : null}
      <div
        aria-label="Conteudo editavel do despacho"
        data-content-class={contentClassName || ''}
        contentEditable
        suppressContentEditableWarning
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        dangerouslySetInnerHTML={{ __html: content }}
      />
    </div>
  ),
}));

vi.mock('@/lib/suapClipboard', () => ({
  copySuapDocumentToClipboard: vi.fn().mockResolvedValue('html'),
}));

vi.mock('@/lib/suapCloneAutomation', () => ({
  buildSuapCloneUrl: vi.fn(() => 'https://suap.local/clone'),
}));

const processoCompleto: SuapProcesso = {
  id: 'proc-1', suapId: '1', url: 'https://suap.local/1', status: 'success',
  numProcesso: '23035.000001.2026-11', beneficiario: 'Fornecedor Teste', assunto: 'Servico de apoio',
  dadosCompletos: { val_nf: '1250,00', empenhos: ['2026NE000001'] },
};

function renderDialog(processos: SuapProcesso[], initialQueue = createDispatchQueue(processos)) {
  function Harness() {
    const [queue, setQueue] = useState<DispatchQueueState | null>(initialQueue);
    const [open, setOpen] = useState(true);
    return <SuapDocumentGeneratorDialog open={open} onOpenChange={setOpen} processos={processos} queue={queue} onQueueChange={setQueue} />;
  }
  return render(<Harness />);
}

describe('SuapDocumentGeneratorDialog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gera despacho assistido e permite trocar o modelo da minuta', async () => {
    renderDialog([processoCompleto]);

    await waitFor(() => expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('Fornecedor Teste'));
    expect(screen.queryByText('Modelo da minuta')).not.toBeInTheDocument();
    expect(screen.queryByText('Minuta assistida')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('combobox')[0]);
    fireEvent.click(screen.getByText('Bolsa sem projeto'));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar modelo' }));

    expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('pelo(s) bolsista(s)');
    expect(screen.getByLabelText('Previa editavel do despacho')).not.toHaveTextContent('Despacho para Fornecedor Teste');
  });

  it('mantem o marcador quando a extracao parcial nao trouxe o campo', async () => {
    renderDialog([{ ...processoCompleto, status: 'incomplete_extraction', beneficiario: undefined }]);

    await waitFor(() => expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('[favorecido]'));
  });

  it('abre formulario manual para processo ainda sem extracao por IA', () => {
    renderDialog([{ ...processoCompleto, status: 'queued_extraction' }]);

    expect(screen.getAllByText('Preenchimento manual')).toHaveLength(1);
    expect(screen.getByDisplayValue('23035.000001.2026-11')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar despacho' }));
    expect(screen.getByLabelText('Previa editavel do despacho')).toBeInTheDocument();
  });

  it('oferece Servico e Aquisicao como modelos manuais independentes', () => {
    renderDialog([{ ...processoCompleto, status: 'queued_extraction' }]);

    expect(screen.queryByText('Tipo')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('combobox')[0]);
    expect(screen.getAllByText('Servi\u00e7o')).not.toHaveLength(0);
    fireEvent.click(screen.getByText('Aquisi\u00e7\u00e3o'));
    fireEvent.click(screen.getByRole('button', { name: 'Gerar despacho' }));

    expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('recebimento do objeto adquirido');
    expect(screen.queryByText('Tipo')).not.toBeInTheDocument();
  });

  it('navega e preserva a fila por processo', async () => {
    renderDialog([processoCompleto, { ...processoCompleto, id: 'proc-2', suapId: '2', numProcesso: '23035.000002.2026-12' }]);

    await screen.findByLabelText('Previa editavel do despacho');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Proximo/i })); });
    await screen.findByText('2 de 2 documento(s)');
    await screen.findByLabelText('Previa editavel do despacho');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Anterior/i })); });
    await screen.findByText('1 de 2 documento(s)');
  });

  it('copia e clona o HTML efetivamente editado em modo de revisao', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderDialog([processoCompleto]);

    await screen.findByLabelText('Previa editavel do despacho');
    const editor = screen.getByLabelText('Conteudo editavel do despacho');
    editor.innerHTML = '<p>Despacho revisado</p>';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(copySuapDocumentToClipboard).toHaveBeenCalledWith('<p>Despacho revisado</p>'));

    fireEvent.click(screen.getByRole('button', { name: /Clonar no SUAP/i }));
    expect(buildSuapCloneUrl).toHaveBeenCalledWith({ documentType: 'despacho', html: '<p>Despacho revisado</p>', mode: 'review' });
    expect(openSpy).toHaveBeenCalledWith('https://suap.local/clone', '_blank', 'noopener,noreferrer');

    openSpy.mockRestore();
    confirmSpy.mockRestore();
  });

  it('gera, copia e clona despacho avulso sem processo vinculado', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderDialog([], createStandaloneDispatchQueue());

    expect(screen.queryByText('Este processo nao esta mais disponivel no espelho SUAP.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar despacho' }));
    await screen.findByLabelText('Previa editavel do despacho');
    expect(screen.getByLabelText('Previa editavel do despacho')).not.toHaveTextContent('Processo n.');
    const editor = screen.getByLabelText('Conteudo editavel do despacho');
    editor.innerHTML = '<p>Despacho avulso revisado</p>';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(copySuapDocumentToClipboard).toHaveBeenCalledWith('<p>Despacho avulso revisado</p>'));
    fireEvent.click(screen.getByRole('button', { name: /Clonar no SUAP/i }));
    expect(buildSuapCloneUrl).toHaveBeenCalledWith({ documentType: 'despacho', html: '<p>Despacho avulso revisado</p>', mode: 'review' });
    openSpy.mockRestore();
    confirmSpy.mockRestore();
  });
  it('executes the mixed queue for complete AI, partial AI, and manual entry', async () => {
    const partial = { ...processoCompleto, id: 'proc-2', suapId: '2', status: 'incomplete_extraction', beneficiario: undefined };
    const manual = { ...processoCompleto, id: 'proc-3', suapId: '3', status: 'extraction_failed' };
    renderDialog([processoCompleto, partial, manual]);

    await screen.findByLabelText('Previa editavel do despacho');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Proximo/i })); });
    await waitFor(() => expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('[favorecido]'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Proximo/i })); });
    await waitFor(() => expect(screen.getAllByText('Preenchimento manual')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Gerar despacho' }));
    expect(screen.getByLabelText('Previa editavel do despacho')).toBeInTheDocument();
  });

  it('allows skipping a process no longer available without interrupting the batch', async () => {
    const queue = createDispatchQueue([{ ...processoCompleto, id: 'ausente' }, processoCompleto]);
    renderDialog([processoCompleto], queue);

    expect(screen.getByText('Este processo nao esta mais disponivel no espelho SUAP.')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Pular/i })); });
    await screen.findByText('2 de 2 documento(s)');
  });

  it('stops an assisted-context error and retries only when requested', async () => {
    vi.mocked(buildResolvedContextFromSuapProcess).mockRejectedValueOnce(new Error('Contexto indisponivel'));
    renderDialog([processoCompleto]);

    await screen.findByText('Contexto indisponivel');
    expect(screen.queryByLabelText('Conteudo editavel do despacho')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }));
    await screen.findByLabelText('Previa editavel do despacho');
  });

  it('move o titulo para a lateral, remove header e Outro documento e aplica tokens semanticos no modo embutido', async () => {
    const onOpenChange = vi.fn();
    function EmbeddedHarness() {
      const [queue, setQueue] = useState<DispatchQueueState | null>(() => createDispatchQueue([processoCompleto]));
      return (
        <SuapDocumentGeneratorDialog
          open
          embedded
          onOpenChange={onOpenChange}
          processos={[processoCompleto]}
          queue={queue}
          onQueueChange={setQueue}
        />
      );
    }
    render(<EmbeddedHarness />);

    const preview = await screen.findByLabelText('Previa editavel do despacho');
    expect(document.querySelector('header')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Despacho de Liquidação' })).toBeInTheDocument();
    expect(screen.queryByText('Dados extraídos por IA')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Outro documento/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anterior/i })).not.toBeInTheDocument();

    expect(preview.className).not.toContain('bg-white');
    expect(preview.className).not.toContain('bg-background/60');
    expect(preview.className).toContain('bg-card');
    expect(preview.className).toContain('suap-dispatch-editor-surface');
    const editor = await screen.findByLabelText('Conteudo editavel do despacho');
    expect(editor.getAttribute('data-content-class')).not.toContain('text-black');
    expect(editor.getAttribute('data-content-class')).toContain('text-foreground');

    const closeBtn = screen.getByRole('button', { name: 'Fechar' });
    expect(screen.getByTestId('toolbar-right')).toContainElement(closeBtn);
  });

  it('permite editar o modelo selecionado e criar/excluir novo modelo diretamente da tela', async () => {
    const onSaveBuiltInModel = vi.fn(async (finalidade, template) => ({
      campus: 'Currais Novos',
      modelos: { [finalidade]: template },
    }));
    const onSaveCustomModel = vi.fn(async (model) => ({
      id: model.id || 'custom-diarias',
      ...model,
    }));
    const onDeleteCustomModel = vi.fn(async () => undefined);

    function ModelHarness() {
      const [queue, setQueue] = useState<DispatchQueueState | null>(() => createDispatchQueue([processoCompleto]));
      const [customModels, setCustomModels] = useState<Array<{ id: string; nome: string; destinatario: string; assunto: string; texto: string }>>([]);
      return (
        <SuapDocumentGeneratorDialog
          open
          embedded
          onOpenChange={vi.fn()}
          processos={[processoCompleto]}
          queue={queue}
          onQueueChange={setQueue}
          customModels={customModels}
          onSaveBuiltInModel={onSaveBuiltInModel}
          onSaveCustomModel={async (model) => {
            const saved = await onSaveCustomModel(model);
            setCustomModels((current) => [...current.filter((item) => item.id !== saved.id), saved]);
            return saved;
          }}
          onDeleteCustomModel={async (id) => {
            await onDeleteCustomModel(id);
            setCustomModels((current) => current.filter((item) => item.id !== id));
          }}
        />
      );
    }

    render(<ModelHarness />);
    await screen.findByLabelText('Previa editavel do despacho');

    // 1. Editar modelo padrão selecionado (Serviço)
    fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
    const textoInput = screen.getByLabelText('Texto do despacho');
    fireEvent.change(textoInput, { target: { value: 'Texto personalizado para {favorecido} no valor de {valor}.' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar modelo/i }));

    await waitFor(() => expect(onSaveBuiltInModel).toHaveBeenCalledWith('servico', expect.objectContaining({
      texto: 'Texto personalizado para {favorecido} no valor de {valor}.',
    })));
    await waitFor(() => expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('Texto personalizado para FORNECEDOR TESTE'));

    // 2. Criar novo modelo personalizado
    fireEvent.click(screen.getByRole('button', { name: /Novo/i }));
    fireEvent.change(screen.getByLabelText('Nome do modelo'), { target: { value: 'Despacho de diárias' } });
    fireEvent.change(screen.getByLabelText('Assunto'), { target: { value: 'Concessão de diárias' } });
    fireEvent.change(screen.getByLabelText('Texto do despacho'), { target: { value: 'Autorizo diárias para {favorecido}.\n\nAtenciosamente,' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar modelo/i }));

    await waitFor(() => expect(onSaveCustomModel).toHaveBeenCalledWith(expect.objectContaining({
      nome: 'Despacho de diárias',
      assunto: 'Concessão de diárias',
    })));
    await waitFor(() => expect(screen.getByLabelText('Previa editavel do despacho')).toHaveTextContent('Autorizo diárias para FORNECEDOR TESTE'));

    // 3. Reabrir o modelo personalizado e excluir
    fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
    fireEvent.click(screen.getByRole('button', { name: /Excluir/i }));
    await waitFor(() => expect(onDeleteCustomModel).toHaveBeenCalledWith('custom-diarias'));
  });
});
