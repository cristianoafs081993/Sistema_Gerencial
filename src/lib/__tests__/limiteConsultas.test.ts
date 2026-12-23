// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { criarRitmoConsultas, esperaDoLimiteMs, PrazoEsgotadoError } from '@/lib/limiteConsultas';

const erro429 = () => new Error('API 429 em https://dadosabertos.compras.gov.br/x: { "statusCode": 429, "message": "Rate limit is exceeded. Try again in 1 seconds." }');

function relogioFalso() {
  let agora = 0;
  return { now: () => agora, sleep: async (ms: number) => { agora += ms; } };
}

describe('ritmo das consultas ao Compras.gov.br', () => {
  it('reconhece só o erro de limite e o tempo pedido', () => {
    expect(esperaDoLimiteMs(erro429())).toBe(1000);
    expect(esperaDoLimiteMs(new Error('API 429 em x: sem corpo'))).toBe(1000);
    expect(esperaDoLimiteMs(new Error('API 500 em x?numeroItem=429'))).toBeNull();
    expect(esperaDoLimiteMs(new Error('The signal has been aborted'))).toBeNull();
  });

  it('espera e repete a mesma consulta no 429, em vez de falhar', async () => {
    const relogio = relogioFalso();
    const executar = criarRitmoConsultas({ prazo: 60_000 }, relogio);
    const inicios: number[] = [];
    const resultado = await executar(async () => {
      inicios.push(relogio.now());
      if (inicios.length < 3) throw erro429();
      return 'saldo';
    });
    expect(resultado).toBe('saldo');
    expect(inicios).toHaveLength(3);
    expect(inicios[1] - inicios[0]).toBeGreaterThan(1000);
  });

  it('espaça as consultas e fica mais lento depois do limite', async () => {
    const relogio = relogioFalso();
    const executar = criarRitmoConsultas({ prazo: 60_000, intervaloMs: 200 }, relogio);
    const inicios: number[] = [];
    const consulta = async () => { inicios.push(relogio.now()); };
    await executar(consulta); await executar(consulta);
    expect(inicios[1] - inicios[0]).toBe(200);
    let primeira = true;
    await executar(async () => { if (primeira) { primeira = false; throw erro429(); } });
    await executar(consulta); await executar(consulta);
    expect(inicios[3] - inicios[2]).toBe(250);
  });

  it('não repete outros erros e desiste do 429 persistente', async () => {
    let chamadas = 0;
    const executar = criarRitmoConsultas({ prazo: 600_000, tentativas: 3 }, relogioFalso());
    await expect(executar(async () => { chamadas += 1; throw new Error('API 500 em x'); })).rejects.toThrow('API 500');
    expect(chamadas).toBe(1);
    await expect(executar(async () => { chamadas += 1; throw erro429(); })).rejects.toThrow('API 429');
    expect(chamadas).toBe(4);
  });

  it('para no prazo sem fazer a consulta', async () => {
    const executar = criarRitmoConsultas({ prazo: 500 }, relogioFalso());
    await expect(executar(async () => { throw erro429(); })).rejects.toBeInstanceOf(PrazoEsgotadoError);
    let consultou = false;
    await expect(executar(async () => { consultou = true; })).rejects.toBeInstanceOf(PrazoEsgotadoError);
    expect(consultou).toBe(false);
  });
});
