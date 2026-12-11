import { createContext, useContext } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type FakeAuth = { userCampus: { codigo: string; nome: string }; isSuperAdmin: boolean; isAccessLoading: boolean };

const authState: { current: FakeAuth } = {
  current: { userCampus: { codigo: '158155', nome: 'Reitoria' }, isSuperAdmin: false, isAccessLoading: false },
};
const FakeAuthContext = createContext<FakeAuth | null>(null);

vi.mock('@/contexts/AuthContext', () => ({
  useOptionalAuth: () => useContext(FakeAuthContext) ?? authState.current,
  CampusViewProvider: ({ campus, children }: { campus: FakeAuth['userCampus']; children: React.ReactNode }) => (
    <FakeAuthContext.Provider value={{ ...authState.current, userCampus: campus }}>{children}</FakeAuthContext.Provider>
  ),
}));

import {
  CampusConsultaProvider,
  isCampusConsultaPath,
  useCampusConsulta,
} from '@/contexts/CampusConsultaContext';

function Probe() {
  const auth = useContext(FakeAuthContext);
  const { campus, campusProprio } = useCampusConsulta();
  return (
    <div>
      <span data-testid="dados">{auth?.userCampus.nome ?? authState.current.userCampus.nome}</span>
      <span data-testid="consulta">{campus?.nome ?? 'nenhum'}</span>
      <span data-testid="proprio">{campusProprio?.nome}</span>
      <Link to="/empenhos">empenhos</Link>
      <Link to="/descentralizacoes">descentralizacoes</Link>
      <Link to="/">inicio</Link>
      <Link to="/gerador-documentos">gerador</Link>
    </div>
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CampusConsultaProvider>
        <Probe />
      </CampusConsultaProvider>
    </MemoryRouter>,
  );
}

describe('CampusConsultaProvider', () => {
  beforeEach(() => {
    sessionStorage.clear();
    authState.current = { userCampus: { codigo: '158155', nome: 'Reitoria' }, isSuperAdmin: false, isAccessLoading: false };
  });

  it('o painel do campus troca os dados para o campus consultado', () => {
    renderAt('/painel-campus/158369');
    expect(screen.getByTestId('dados').textContent).toBe('Natal - Central');
    expect(screen.getByTestId('proprio').textContent).toBe('Reitoria');
  });

  it('a PROAD continua no campus ao abrir empenhos e descentralizações', () => {
    renderAt('/painel-campus/158369');
    act(() => fireEvent.click(screen.getByText('empenhos')));
    expect(screen.getByTestId('consulta').textContent).toBe('Natal - Central');
    act(() => fireEvent.click(screen.getByText('descentralizacoes')));
    expect(screen.getByTestId('dados').textContent).toBe('Natal - Central');
  });

  it('ir ao painel da PROAD encerra a consulta', () => {
    renderAt('/painel-campus/158369');
    act(() => fireEvent.click(screen.getByText('inicio')));
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
    act(() => fireEvent.click(screen.getByText('empenhos')));
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
  });

  it('telas fora das orçamentárias encerram a consulta', () => {
    renderAt('/painel-campus/158369');
    act(() => fireEvent.click(screen.getByText('gerador')));
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
    act(() => fireEvent.click(screen.getByText('empenhos')));
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
  });

  it('a consulta sobrevive ao recarregar a tela de empenhos', () => {
    const { unmount } = renderAt('/painel-campus/158369');
    unmount();
    renderAt('/empenhos');
    expect(screen.getByTestId('consulta').textContent).toBe('Natal - Central');
  });

  it('fora do escopo da PROAD não há consulta, nem pelo endereço', () => {
    authState.current = { userCampus: { codigo: '158366', nome: 'Currais Novos' }, isSuperAdmin: false, isAccessLoading: false };
    renderAt('/painel-campus/158369');
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
    expect(screen.getByTestId('dados').textContent).toBe('Currais Novos');
  });

  it('a própria Reitoria não é consultável', () => {
    renderAt('/painel-campus/158155');
    expect(screen.getByTestId('consulta').textContent).toBe('nenhum');
  });

  it('só as telas orçamentárias do campus mantêm a consulta', () => {
    expect(isCampusConsultaPath('/empenhos')).toBe(true);
    expect(isCampusConsultaPath('/planejamento/campus')).toBe(true);
    expect(isCampusConsultaPath('/paineis-reservados/rap')).toBe(true);
    expect(isCampusConsultaPath('/imr-documentacao')).toBe(true);
    expect(isCampusConsultaPath('/imr-documentacao/contrato/abc')).toBe(true);
    expect(isCampusConsultaPath('/cadastro-terceirizados')).toBe(false);
    expect(isCampusConsultaPath('/')).toBe(false);
    expect(isCampusConsultaPath('/importacao-dados')).toBe(false);
    expect(isCampusConsultaPath('/liquidacoes-pagamentos')).toBe(false);
  });
});
