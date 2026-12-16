import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import BolsasPage from '@/pages/Bolsas';
import type { BolsaProjeto } from '@/lib/bolsas';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    userCampus: { codigo: '158366', sigla: 'CN', nome: 'Campus Currais Novos' },
  }),
}));

const { projeto } = vi.hoisted(() => {
  const projeto: BolsaProjeto = {
  id: 'p1',
  org_id: 'org-1',
  campus_uasg: '158366',
  titulo: 'Projeto Teste',
  tipo: 'extensao',
  edital: '12/2026',
  processo_suap: '',
  empenho: '2026NE1',
  vigencia_inicio: null,
  vigencia_fim: null,
  orientador_user_id: null,
  orientador_nome: 'Maria',
  orientador_matricula: '123',
  orientador_email: '',
  orcamento_total: 1000,
  situacao: 'ativo',
  observacoes: '',
  created_at: '',
  updated_at: '',
  };
  return { projeto };
});

vi.mock('@/services/bolsasService', () => ({
  bolsasService: {
    listarProjetos: vi.fn().mockResolvedValue([projeto]),
    listarParcelas: vi.fn().mockResolvedValue([]),
    listarCompetenciasParaAvaliar: vi.fn().mockResolvedValue([]),
    podeGerirProjeto: vi.fn().mockResolvedValue(true),
  },
}));

describe('Bolsas', () => {
  it('poe "Novo projeto" na barra da tabela e nao oferece planilha', async () => {
    render(
      <MemoryRouter>
        <BolsasPage />
      </MemoryRouter>,
    );
    await screen.findAllByText('Projeto Teste');

    const busca = screen.getByPlaceholderText('Buscar projeto ou orientador');
    const barra = busca.closest('div.flex') as HTMLElement;
    expect(within(barra).getByRole('button', { name: /Novo projeto/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Novo projeto/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Planilha/ })).not.toBeInTheDocument();

    fireEvent.click(within(barra).getByRole('button', { name: /Novo projeto/ }));
    await waitFor(() => expect(screen.getByText('Novo projeto de bolsa')).toBeInTheDocument());
  });
});
