import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { CampusViewProvider, useOptionalAuth } from '@/contexts/AuthContext';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import { isReitoriaUasg } from '@/lib/reitoriaProadScope';
import type { UserCampus } from '@/services/userCampus';

/** Só quem está no escopo da PROAD (Reitoria) ou é superadministrador consulta outro campus. */
export function canOpenCampusPanel(auth: { userCampus: { codigo: string }; isSuperAdmin: boolean }) {
  return auth.isSuperAdmin || isReitoriaUasg(auth.userCampus.codigo);
}

const STORAGE_KEY = 'siages-campus-consulta';
const PAINEL_CAMPUS_PREFIX = '/painel-campus/';

/**
 * Telas com os dados orçamentários do campus que a PROAD pode percorrer ao consultar um campus.
 * Ao ir para qualquer outra tela (inclusive o Dashboard da PROAD), a consulta termina e o sistema
 * volta aos dados do "Campus dos dados" do usuário.
 */
export const CAMPUS_CONSULTA_PATHS = [
  '/paineis-reservados',
  '/planejamento',
  '/descentralizacoes',
  '/credito-disponivel',
  '/empenhos',
  '/contratos',
  '/imr-documentacao',
] as const;

export function getPainelCampusUasg(pathname: string): string | null {
  if (!pathname.startsWith(PAINEL_CAMPUS_PREFIX)) return null;
  return pathname.slice(PAINEL_CAMPUS_PREFIX.length).split('/')[0] || null;
}

export function isCampusConsultaPath(pathname: string): boolean {
  if (getPainelCampusUasg(pathname)) return true;
  return CAMPUS_CONSULTA_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** Campus consultável: existe, não é a própria Reitoria. */
function resolveCampus(uasg: string | null | undefined): UserCampus | null {
  const campus = getIfrnCampus(uasg);
  if (!campus || isReitoriaUasg(campus.codigo)) return null;
  return campus;
}

function readStoredUasg(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredUasg(uasg: string | null) {
  try {
    if (uasg) sessionStorage.setItem(STORAGE_KEY, uasg);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

type CampusConsultaValue = {
  /** Campus que a PROAD está consultando, ou null fora da consulta. */
  campus: UserCampus | null;
  /** "Campus dos dados" salvo do usuário (a Reitoria, para a PROAD), mesmo durante a consulta. */
  campusProprio: UserCampus | null;
  /** Termina a consulta e volta aos dados do próprio campus. */
  encerrar: () => void;
};

const CampusConsultaContext = createContext<CampusConsultaValue>({
  campus: null,
  campusProprio: null,
  encerrar: () => {},
});

export function useCampusConsulta() {
  return useContext(CampusConsultaContext);
}

/**
 * Consulta de um campus pela PROAD. Começa em /painel-campus/:uasg e continua nas telas de
 * CAMPUS_CONSULTA_PATHS (empenhos, descentralizações etc.), que passam a mostrar os dados daquele campus.
 * Troca o campus só na tela: o "Campus dos dados" salvo do usuário continua sendo a Reitoria.
 */
export function CampusConsultaProvider({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const auth = useOptionalAuth();
  const [storedUasg, setStoredUasg] = useState<string | null>(readStoredUasg);

  const routeUasg = getPainelCampusUasg(pathname);
  const insideConsulta = isCampusConsultaPath(pathname);

  // O painel do campus define o campus da consulta; sair das telas do campus encerra a consulta.
  useEffect(() => {
    const next = routeUasg ?? (insideConsulta ? storedUasg : null);
    if (next === storedUasg) return;
    setStoredUasg(next);
    writeStoredUasg(next);
  }, [routeUasg, insideConsulta, storedUasg]);

  const allowed = Boolean(auth && !auth.isAccessLoading && canOpenCampusPanel(auth));
  const campus = allowed && insideConsulta ? resolveCampus(routeUasg ?? storedUasg) : null;
  const campusProprio = auth?.userCampus ?? null;

  const value = useMemo<CampusConsultaValue>(
    () => ({
      campus,
      campusProprio,
      encerrar: () => {
        setStoredUasg(null);
        writeStoredUasg(null);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [campus?.codigo, campusProprio?.codigo],
  );

  return (
    <CampusConsultaContext.Provider value={value}>
      {campus ? <CampusViewProvider campus={campus}>{children}</CampusViewProvider> : children}
    </CampusConsultaContext.Provider>
  );
}
