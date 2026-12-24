import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { PENDING_FIELD_HIGHLIGHT_CLASS } from '@/lib/pendingFieldHighlight';

describe('RichTextEditor', () => {
  it('destaca marcadores de campo pendente quando habilitado', async () => {
    render(
      <RichTextEditor
        content="<p>Revise [CAMPO PENDENTE: Nome da Unidade Demandante, ex: IFRN Campus Currais Novos].</p>"
        onChange={vi.fn()}
        highlightPendingFields
      />,
    );

    expect(await screen.findByText(/CAMPO PENDENTE/i)).toBeInTheDocument();

    await waitFor(() => {
      const marker = document.querySelector(`.${PENDING_FIELD_HIGHLIGHT_CLASS}`);
      expect(marker).toBeInTheDocument();
      expect(marker).toHaveTextContent('CAMPO PENDENTE');
      expect(marker).toHaveAttribute('style', expect.stringContaining('background-color'));
    });
  });

  it('nao destaca marcadores de campo pendente quando desabilitado', async () => {
    render(
      <RichTextEditor
        content="<p>Revise [CAMPO PENDENTE: estimativa de valor].</p>"
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText(/CAMPO PENDENTE/i)).toBeInTheDocument();
    expect(document.querySelector(`.${PENDING_FIELD_HIGHLIGHT_CLASS}`)).not.toBeInTheDocument();
  });

  it('destaca placeholders entre colchetes quando solicitado', async () => {
    render(
      <RichTextEditor
        content="<p>Beneficiario: [favorecido]</p>"
        onChange={vi.fn()}
        highlightPendingFields
        highlightBracketPlaceholders
      />,
    );

    await waitFor(() => {
      const marker = document.querySelector(`.${PENDING_FIELD_HIGHLIGHT_CLASS}`);
      expect(marker).toHaveTextContent('[favorecido]');
      expect(marker).toHaveStyle({ color: 'rgb(185, 28, 28)' });
    });
  });

  it('exibe comandos de formatacao com rotulos acessiveis', () => {
    render(<RichTextEditor content="<p>Texto</p>" onChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Negrito' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Centralizar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();
  });

  it('mantem a tabela depois de editar quando permiteTabelas esta ligado', async () => {
    const onChange = vi.fn();
    render(<RichTextEditor content="<p>Itens</p><table><tbody><tr><td><p>Banco</p></td></tr></tbody></table>" onChange={onChange} permiteTabelas />);
    await screen.findByText('Banco');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Centralizar' }));

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const html = String(onChange.mock.calls.at(-1)?.[0]);
    expect(html).toContain('text-align: center');
    expect(html).toContain('<table');
    expect(html).toContain('Banco');
  });

  it('avisa ja a primeira edicao quando o HTML recebido so muda de forma no editor', async () => {
    const onChange = vi.fn();
    render(<RichTextEditor content="<p><b>Clausula</b></p>" onChange={onChange} />);
    await screen.findByText('Clausula');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Centralizar' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toContain('<strong>Clausula</strong>');
  });
});
