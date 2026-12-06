import { REITORIA_UASG } from '@/lib/suapPlanUnits';

/**
 * Na Reitoria (UG 158155) o SIAGES cobre só a PROAD. A NE é emitida pela UG e não traz a unidade
 * que a executa, mas o Plano Interno traz: no padrão do IFRN o PI tem 11 posições
 * (L + ação + P/N + 2 dígitos + área + N) e a área "AD" é a da Administração
 * (ex.: L20RLP01ADN, L20RGP60ADN, L00PWP99ADN). Folha (GP), ensino (EN), TEDs e demais
 * unidades sistêmicas ficam de fora.
 */
const PROAD_PLANO_INTERNO = /^L[0-9A-Z]{4}[A-Z][0-9]{2}AD[A-Z]$/i;

export function isReitoriaUasg(campusUasg: string | null | undefined): boolean {
  return campusUasg === REITORIA_UASG;
}

export function isPlanoInternoProad(planoInterno: string | null | undefined): boolean {
  const codigo = String(planoInterno ?? '').trim().split(/\s/)[0] ?? '';
  return PROAD_PLANO_INTERNO.test(codigo);
}

/** Recorta os empenhos ao escopo coberto pelo SIAGES na UG (na Reitoria, só os da PROAD). */
export function scopeEmpenhosToCampus<T extends { planoInterno?: string | null }>(
  empenhos: T[],
  campusUasg: string | null | undefined,
): T[] {
  if (!isReitoriaUasg(campusUasg)) return empenhos;
  return empenhos.filter((empenho) => isPlanoInternoProad(empenho.planoInterno));
}

/**
 * Recorta o planejado ao mesmo escopo dos empenhos. A PROAD planeja no SUAP algumas atividades em PIs de
 * outras unidades (ex.: L21IVP23AEN e L2994P23AEN, da DIAE), cujas NEs não entram no escopo PROAD; sem
 * este recorte elas apareciam no painel com planejado e nenhum empenho.
 */
export function scopeAtividadesToCampus<T extends { planoInterno?: string | null }>(
  atividades: T[],
  campusUasg: string | null | undefined,
): T[] {
  if (!isReitoriaUasg(campusUasg)) return atividades;
  return atividades.filter((atividade) => isPlanoInternoProad(atividade.planoInterno));
}
