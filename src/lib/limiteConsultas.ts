/**
 * Ritmo das consultas a uma API com limite por segundo (Dados Abertos Compras.gov.br).
 * As consultas saem espaçadas; quando a API responde 429, todas esperam o tempo pedido e a mesma consulta
 * é repetida, em vez de virar falha.
 */
export class PrazoEsgotadoError extends Error {
  constructor() {
    super('Tempo da rodada esgotado antes da consulta.');
    this.name = 'PrazoEsgotadoError';
  }
}

/** Milissegundos pedidos por uma resposta 429 ("Try again in 1 seconds."); null quando o erro não é de limite. */
export function esperaDoLimiteMs(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!/^API 429\b/.test(message)) return null;
  const seconds = Number(message.match(/try again in (\d+) second/i)?.[1] ?? 1);
  return Math.min(Math.max(seconds, 1), 60) * 1000;
}

type Relogio = { now: () => number; sleep: (ms: number) => Promise<void> };

const RELOGIO: Relogio = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const FOLGA_APOS_LIMITE_MS = 250;
const INTERVALO_MAXIMO_MS = 1500;

/** Devolve `executar(consulta)`, que lança PrazoEsgotadoError quando a consulta só caberia depois do prazo. */
export function criarRitmoConsultas(
  { prazo, intervaloMs = 200, tentativas = 6 }: { prazo: number; intervaloMs?: number; tentativas?: number },
  relogio: Relogio = RELOGIO,
) {
  let proxima = 0;
  let intervalo = intervaloMs;

  return async function executar<T>(consulta: () => Promise<T>): Promise<T> {
    for (let tentativa = 1; ; tentativa += 1) {
      // A espera é refeita se outra consulta receber 429 enquanto esta aguarda a vez.
      for (;;) {
        const agora = relogio.now();
        if (Math.max(agora, proxima) >= prazo) throw new PrazoEsgotadoError();
        if (agora >= proxima) break;
        await relogio.sleep(proxima - agora);
      }
      proxima = relogio.now() + intervalo;
      try {
        return await consulta();
      } catch (error) {
        const espera = esperaDoLimiteMs(error);
        if (espera === null || tentativa >= tentativas) throw error;
        proxima = Math.max(proxima, relogio.now() + espera + FOLGA_APOS_LIMITE_MS);
        intervalo = Math.min(Math.round(intervalo * 1.25), INTERVALO_MAXIMO_MS);
      }
    }
  };
}
