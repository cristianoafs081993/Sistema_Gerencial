import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

type ForwardPayload = { suapId: string; semDespacho?: boolean; despacho: string; campus: { id: string; text: string } | null; setor: { id: string; text: string } | null; papel: string };
type ForwardWindow = typeof window & {
  __SIAGES_SUAP_FORWARD_TEST__?: boolean;
  __siagesForwardProcessLoaded?: boolean;
  __siagesForwardProcess?: { parsePayloadFromHash: (hash: string) => ForwardPayload | null; run: (payload: ForwardPayload) => Promise<boolean>; init: () => Promise<void> };
};

const payload = {
  source: 'siages',
  version: 1,
  action: 'suap_forward_process',
  suapId: '501333',
  despacho: 'Ao Diretor geral para autorização de pagamento',
  campus: { id: '3', text: 'CN' },
  setor: { id: '841', text: 'DG/CN' },
  papel: 'ASSISTENTE EM ADMINISTRACAO',
};

// Form as served by SUAP before select2 picks a sector: campus preselected, sector empty.
const formHtml = `
  <form id="tramite_formencaminharparasetor" method="POST">
    <textarea name="despacho_corpo" id="id_despacho_corpo"></textarea>
    <input type="radio" name="tipo_busca_setor" value="autocompletar" id="id_tipo_busca_setor_0">
    <input type="radio" name="tipo_busca_setor" value="arvore" id="id_tipo_busca_setor_1" checked>
    <select id="destinatario_uo_gA86BUQ87k" name="destinatario_uo"><option value="3" selected>CN</option></select>
    <select id="destinatario_setor_autocompletar_kgt6L3SgkV" name="destinatario_setor_autocompletar"></select>
    <select name="papel" id="id_papel">
      <option value="" selected>---------</option>
      <option value="19532">ASSISTENTE EM ADMINISTRACAO</option>
      <option value="110853">DIRETOR(A) DE DIRETORIA - SUB-CHEFIA - DIAD/CN</option>
    </select>
    <input type="password" name="senha" id="id_senha">
  </form>`;

describe('automação do encaminhamento à DG/CN (encdg)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = formHtml;
    const testWindow = window as ForwardWindow;
    testWindow.__SIAGES_SUAP_FORWARD_TEST__ = true;
    delete testWindow.__siagesForwardProcessLoaded;
    window.eval(readFileSync(extensionFixturePath('forward-process-main.js'), 'utf8'));
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('lê somente payloads de encaminhamento do SIAGES no hash', () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    expect(api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}`)).toEqual({
      suapId: '501333',
      despacho: payload.despacho,
      campus: payload.campus,
      setor: payload.setor,
      papel: payload.papel,
    });
    expect(api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify({ ...payload, action: 'suap_upload_document' }))}`)).toBeNull();
    expect(api.parsePayloadFromHash('#outro=1')).toBeNull();
  });

  it('preenche despacho, campus, setor e perfil sem tocar na senha', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const parsed = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}`)!;
    const sectorChanges = vi.fn();
    document.querySelector('[name="destinatario_setor_autocompletar"]')!.addEventListener('change', sectorChanges);

    const task = api.run(parsed);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(task).resolves.toBe(true);

    const form = document.getElementById('tramite_formencaminharparasetor') as HTMLFormElement;
    const data = new FormData(form);
    expect(data.get('despacho_corpo')).toBe('Ao Diretor geral para autorização de pagamento');
    expect(data.get('tipo_busca_setor')).toBe('autocompletar');
    expect(data.get('destinatario_uo')).toBe('3');
    expect(data.get('destinatario_setor_autocompletar')).toBe('841');
    expect(document.querySelector('[name="destinatario_setor_autocompletar"] option[value="841"]')).toHaveTextContent('DG/CN');
    expect(sectorChanges).toHaveBeenCalled();
    expect(data.get('papel')).toBe('19532');
    expect(data.get('senha')).toBe('');
    expect(document.activeElement).toBe(document.getElementById('id_senha'));
    expect(document.getElementById('siages-suap-forward-notice')).toHaveTextContent('Informe a senha');
  });

  it('preserva os parágrafos do despacho configurado e cita o setor escolhido no aviso', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const custom = { ...payload, despacho: 'À COFIN para pagamento.\r\n\r\n\r\nPrazo:   hoje.', setor: { id: '1234', text: 'COFIN/CN' } };
    const parsed = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(custom))}`)!;
    expect(parsed.despacho).toBe('À COFIN para pagamento.\n\nPrazo: hoje.');

    const task = api.run(parsed);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(task).resolves.toBe(true);
    expect((document.getElementById('id_despacho_corpo') as HTMLTextAreaElement).value).toBe('À COFIN para pagamento.\n\nPrazo: hoje.');
    expect(document.getElementById('siages-suap-forward-notice')).toHaveTextContent('encaminhamento para COFIN/CN preenchido');
  });

  it('prossegue sem erro quando o perfil não existe para o usuário, deixando a escolha manual', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const task = api.run({ ...api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}`)!, papel: 'PERFIL INEXISTENTE' });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(task).resolves.toBe(true);
    const notice = document.getElementById('siages-suap-forward-notice') as HTMLElement;
    expect(notice).toHaveTextContent('encaminhamento para DG/CN preenchido. Escolha o perfil manualmente');
    expect(notice.style.background).toBe('rgb(5, 150, 105)');
    expect((document.getElementById('id_despacho_corpo') as HTMLTextAreaElement).value).toBe(payload.despacho);
    expect((document.querySelector('[name="destinatario_setor_autocompletar"]') as HTMLSelectElement).value).toBe('841');
    expect((document.getElementById('id_papel') as HTMLSelectElement).value).toBe('');
    expect(document.activeElement).toBe(document.getElementById('id_senha'));
  });

  it('seleciona o perfil pela ordem numérica ignorando a opção vazia e segue manualmente quando a posição não existe', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const base = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}`)!;

    const firstTask = api.run({ ...base, papel: '#2' });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(firstTask).resolves.toBe(true);
    expect((document.getElementById('id_papel') as HTMLSelectElement).value).toBe('110853');
    expect(document.getElementById('siages-suap-forward-notice')).toHaveTextContent('Informe a senha');

    (document.getElementById('id_papel') as HTMLSelectElement).value = '';
    const missingTask = api.run({ ...base, papel: '#3' });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(missingTask).resolves.toBe(true);
    expect((document.getElementById('id_papel') as HTMLSelectElement).value).toBe('');
    const notice = document.getElementById('siages-suap-forward-notice') as HTMLElement;
    expect(notice).toHaveTextContent('Escolha o perfil manualmente');
    expect(notice.style.background).toBe('rgb(5, 150, 105)');
  });

  it('não interrompe o preenchimento quando o campo de perfil não está presente no formulário', async () => {
    document.getElementById('id_papel')?.remove();
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const base = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}`)!;

    const task = api.run(base);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(task).resolves.toBe(true);
    expect((document.getElementById('id_despacho_corpo') as HTMLTextAreaElement).value).toBe(payload.despacho);
    expect((document.querySelector('[name="destinatario_setor_autocompletar"]') as HTMLSelectElement).value).toBe('841');
    const notice = document.getElementById('siages-suap-forward-notice') as HTMLElement;
    expect(notice).toHaveTextContent('Escolha o perfil manualmente');
    expect(notice.style.background).toBe('rgb(5, 150, 105)');
  });

  it('permite deixar o perfil em branco sem alterar o campo nem exibir erro', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const base = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify({ ...payload, papel: '' }))}`)!;
    expect(base.papel).toBe('');

    const task = api.run(base);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(task).resolves.toBe(true);
    expect((document.getElementById('id_papel') as HTMLSelectElement).value).toBe('');
    expect(document.getElementById('siages-suap-forward-notice')).toHaveTextContent('Informe a senha');
  });

  it('lê e preenche encaminhamento sem despacho mesmo sem campo de despacho nem senha no formulário', async () => {
    document.body.innerHTML = `
      <form id="suap-search-form"><input name="q"></form>
      <form id="encaminhar_sem_despacho_form" method="POST">
        <input type="radio" name="tipo_busca_setor" value="autocompletar" id="id_tipo_busca_setor_0">
        <input type="radio" name="tipo_busca_setor" value="arvore" id="id_tipo_busca_setor_1" checked>
        <select id="destinatario_uo" name="destinatario_uo"><option value="3" selected>CN</option></select>
        <select id="destinatario_setor_autocompletar" name="destinatario_setor_autocompletar"></select>
        <select name="papel" id="id_papel">
          <option value="" selected>---------</option>
          <option value="19532">ASSISTENTE EM ADMINISTRACAO</option>
        </select>
      </form>`;
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const semDespachoPayload = {
      source: 'siages',
      version: 1,
      action: 'suap_forward_process',
      suapId: '501333',
      semDespacho: true,
      campus: { id: '3', text: 'CN' },
      setor: { id: '900', text: 'COFIN/CN' },
      papel: 'ASSISTENTE EM ADMINISTRACAO',
    };
    const parsed = api.parsePayloadFromHash(`#siagesEncaminhar=${encodeURIComponent(JSON.stringify(semDespachoPayload))}`)!;
    expect(parsed).toEqual({
      suapId: '501333',
      semDespacho: true,
      despacho: '',
      campus: { id: '3', text: 'CN' },
      setor: { id: '900', text: 'COFIN/CN' },
      papel: 'ASSISTENTE EM ADMINISTRACAO',
    });

    const originalPathname = window.location.pathname;
    window.history.replaceState({}, '', '/processo_eletronico/processo/encaminhar_sem_despacho/501333/');
    try {
      const task = api.run(parsed);
      await vi.advanceTimersByTimeAsync(2000);
      await expect(task).resolves.toBe(true);
      const form = document.getElementById('encaminhar_sem_despacho_form') as HTMLFormElement;
      const data = new FormData(form);
      expect(data.get('tipo_busca_setor')).toBe('autocompletar');
      expect(data.get('destinatario_uo')).toBe('3');
      expect(data.get('destinatario_setor_autocompletar')).toBe('900');
      expect(data.get('papel')).toBe('19532');
      expect(document.getElementById('siages-suap-forward-notice')).toHaveTextContent('SIAGES: encaminhamento para COFIN/CN preenchido. Confira os dados e clique em Salvar.');
    } finally {
      window.history.replaceState({}, '', originalPathname);
    }
  });

  it('preserva o parâmetro siagesFlow no hash ao limpar siagesEncaminhar', async () => {
    const api = (window as ForwardWindow).__siagesForwardProcess!;
    const originalUrl = window.location.href;
    const flowToken = encodeURIComponent(JSON.stringify({ v: 1, next: 'upload:up', processId: '498930', steps: 1 }));
    window.history.replaceState({}, '', `/processo_eletronico/processo/encaminhar/501333/#siagesEncaminhar=${encodeURIComponent(JSON.stringify(payload))}&siagesFlow=${flowToken}`);
    try {
      const task = api.init();
      await vi.advanceTimersByTimeAsync(2000);
      await task;
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      expect(params.get('siagesEncaminhar')).toBeNull();
      expect(params.get('siagesFlow')).not.toBeNull();
    } finally {
      window.history.replaceState({}, '', originalUrl);
    }
  });
});
