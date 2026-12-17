import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BolsaProjetoForm } from '@/components/bolsas/BolsaProjetoForm';
import type { BolsaProjeto } from '@/lib/bolsas';

const { salvarProjeto } = vi.hoisted(() => ({ salvarProjeto: vi.fn() }));
vi.mock('@/services/bolsasService', () => ({ bolsasService: { salvarProjeto } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const projeto: BolsaProjeto = {
  id: 'p1', org_id: 'o', campus_uasg: '158366', titulo: 'Projeto Teste', tipo: 'extensao', edital: '12/2026', processo_suap: '',
  empenho: '2026NE1', vigencia_inicio: null, vigencia_fim: null, orientador_user_id: null, orientador_nome: 'Maria',
  orientador_matricula: '123', orientador_email: '', orcamento_total: 1000, situacao: 'ativo', observacoes: '', created_at: '', updated_at: '',
};

describe('BolsaProjetoForm (aba Dados básicos)', () => {
  it('mostra os dados sem deixar editar para quem nao gere o projeto', () => {
    render(<BolsaProjetoForm projeto={projeto} somenteLeitura onSaved={vi.fn()} />);
    expect(screen.getByLabelText('Título')).toHaveValue('Projeto Teste');
    expect(screen.getByLabelText('Título')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
  });

  it('salva a edicao do projeto', async () => {
    salvarProjeto.mockResolvedValue({ ...projeto, titulo: 'Novo título' });
    const onSaved = vi.fn();
    render(<BolsaProjetoForm projeto={projeto} previsto={500} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Novo título' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(salvarProjeto).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Novo título' }), 'p1');
  });
});
