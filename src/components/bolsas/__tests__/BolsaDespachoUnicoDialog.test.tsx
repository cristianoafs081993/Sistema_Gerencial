import { fireEvent, render, screen } from '@testing-library/react';

import { BolsaDespachoUnicoDialog } from '@/components/bolsas/BolsaDespachoUnicoDialog';
import type { EntradaDeDespachoDoLote } from '@/lib/bolsaDespachos';

const projeto = (id: string, titulo: string, tipo: 'ensino' | 'extensao'): EntradaDeDespachoDoLote => ({
  projetoId: id,
  projeto: { titulo, tipo, edital: '1/2026', processo_suap: '', empenho: '2026NE1', orientador_nome: 'Maria' },
  ano: 2026,
  mes: 11,
  bolsistas: [{ nome: 'Ana', matricula: '1', valor: 700 }],
  campus: 'Currais Novos',
});

const entradas = [projeto('a', 'Projeto de ensino', 'ensino'), projeto('b', 'Projeto de extensão', 'extensao')];

describe('BolsaDespachoUnicoDialog', () => {
  it('comeca com todos os projetos marcados e gera so com os que ficaram', () => {
    const onGerar = vi.fn();
    render(<BolsaDespachoUnicoDialog open onOpenChange={() => undefined} entradas={entradas} onGerar={onGerar} />);
    expect(screen.getByText(/2 projeto\(s\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Projeto de extensão' }));
    expect(screen.getByText(/1 projeto\(s\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Gerar despacho/ }));
    expect(onGerar).toHaveBeenCalledWith([entradas[0]]);
  });

  it('nao deixa gerar sem nenhum projeto marcado', () => {
    render(<BolsaDespachoUnicoDialog open onOpenChange={() => undefined} entradas={entradas} onGerar={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar todos os projetos' }));
    expect(screen.getByRole('button', { name: /Gerar despacho/ })).toBeDisabled();
  });
});
