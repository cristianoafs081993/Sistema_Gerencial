import { fireEvent, render, screen } from '@testing-library/react';

import { MobileCardList, MobileDataCard, ResponsiveDataView } from '@/components/design-system/ResponsiveDataView';

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
}

describe('ResponsiveDataView', () => {
  const originalWidth = window.innerWidth;

  afterEach(() => setWidth(originalWidth));

  it('mostra só a tabela a partir do tablet', () => {
    setWidth(1024);
    render(<ResponsiveDataView table={<table aria-label="tabela" />} mobile={<p>cards</p>} />);

    expect(screen.getByRole('table', { name: 'tabela' })).toBeInTheDocument();
    expect(screen.queryByText('cards')).not.toBeInTheDocument();
  });

  it('mostra só os cards no celular, já no primeiro render', () => {
    setWidth(360);
    render(<ResponsiveDataView table={<table aria-label="tabela" />} mobile={<p>cards</p>} />);

    expect(screen.getByText('cards')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('MobileDataCard', () => {
  it('abre o item pelo toque ou pelo teclado sem disparar ao usar as ações', () => {
    const onClick = vi.fn();
    const onAction = vi.fn();
    render(
      <MobileDataCard
        title="2026NE000120"
        value="R$ 10,00"
        ariaLabel="Abrir empenho"
        onClick={onClick}
        actions={<button type="button" onClick={onAction}>Favoritar</button>}
        fields={[{ label: 'Processo', value: '23037.001/2026' }, { label: 'Vazio', value: undefined }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Favoritar' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir empenho' }), { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Processo')).toBeInTheDocument();
    expect(screen.queryByText('Vazio')).not.toBeInTheDocument();
  });
});

describe('MobileCardList', () => {
  it('mostra a mensagem de lista vazia', () => {
    render(<MobileCardList isEmpty empty="Nada por aqui." />);
    expect(screen.getByText('Nada por aqui.')).toBeInTheDocument();
  });
});
