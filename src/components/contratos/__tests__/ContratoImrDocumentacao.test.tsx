import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ContratoImrDocumentacao } from '@/components/contratos/ContratoImrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';
import type { ImrCompetencia, ImrContrato } from '@/lib/imrDocumentacao';

const renderCard = () =>
  render(
    <MemoryRouter>
      <ContratoImrDocumentacao contratoApiId="contrato-api-1" campusUasg="158366" />
    </MemoryRouter>,
  );

describe('ContratoImrDocumentacao', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('lista as medições do contrato com status e link para a conferência', async () => {
    const spy = vi.spyOn(imrDocumentacaoService, 'getDocumentacaoDoContrato').mockResolvedValue({
      contrato: { id: 'imr-1' } as ImrContrato,
      competencias: [
        {
          id: 'comp-11',
          ano: 2026,
          mes: 11,
          status: 'em_conferencia',
          prazo_entrega: '2026-12-05',
          documentos: [],
        } as unknown as ImrCompetencia,
      ],
    });

    renderCard();

    const card = screen.getByRole('region', { name: 'Documentação IMR' });
    expect(await within(card).findByText('Novembro/2026')).toBeInTheDocument();
    expect(within(card).getByText('Em conferência')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Novembro\/2026/ })).toHaveAttribute('href', '/imr-documentacao/comp-11');
    expect(spy).toHaveBeenCalledWith('contrato-api-1', { campusUasg: '158366' });
  });

  it('oferece configurar quando o contrato não tem documentação IMR', async () => {
    vi.spyOn(imrDocumentacaoService, 'getDocumentacaoDoContrato').mockResolvedValue({ contrato: null, competencias: [] });

    renderCard();

    expect(await screen.findByText(/ainda não está configurado/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configurar' })).toHaveAttribute('href', '/imr-documentacao?contratoApiId=contrato-api-1');
  });
});
