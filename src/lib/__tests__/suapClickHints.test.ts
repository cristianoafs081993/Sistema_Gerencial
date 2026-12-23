import { readFileSync } from 'node:fs';

import { fireEvent } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

const contentScript = readFileSync(extensionFixturePath('click-hints.js'), 'utf8');

function setRect(element: HTMLElement, left: number, top: number, width = 90, height = 28) {
  element.dataset.hintLeft = String(left);
  element.dataset.hintTop = String(top);
  element.dataset.hintWidth = String(width);
  element.dataset.hintHeight = String(height);
}

function installGeometry() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function getBoundingClientRect() {
    const element = this as HTMLElement;
    const left = Number(element.dataset.hintLeft ?? 10);
    const top = Number(element.dataset.hintTop ?? 10);
    const width = Number(element.dataset.hintWidth ?? 90);
    const height = Number(element.dataset.hintHeight ?? 28);
    return {
      x: left, y: top, left, top, width, height,
      right: left + width, bottom: top + height,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

afterEach(() => {
  document.body.innerHTML = '';
  document.getElementById('suape-click-hints-root')?.remove();
  if ((window as any).__suapeClickHintsKeydownHandler) {
    document.removeEventListener('keydown', (window as any).__suapeClickHintsKeydownHandler, true);
    delete (window as any).__suapeClickHintsKeydownHandler;
  }
  delete (window as any).__suapeClickHintsLoaded;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('modo de atalhos mnemônicos da extensão Suape', () => {
  it('gera dicas estáveis, filtra, confirma ações, foca campos e respeita o teclado fora do modo', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    document.body.innerHTML = `
      <button id="edit-left">Editar</button>
      <button id="edit-right">Editar</button>
      <button id="save">Salvar</button>
      <label for="search">Buscar contrato</label><input id="search" />
      <input id="send" type="submit" value="Enviar" />
      <button id="close" aria-label="Fechar painel"></button>
      <button id="ignored" disabled>Ignorar</button>
    `;

    setRect(document.getElementById('edit-left')!, 20, 20);
    setRect(document.getElementById('edit-right')!, 180, 20);
    setRect(document.getElementById('save')!, 20, 80);
    setRect(document.getElementById('search')!, 20, 140);
    setRect(document.getElementById('send')!, 180, 140);
    setRect(document.getElementById('close')!, 20, 200);
    setRect(document.getElementById('ignored')!, 180, 200);

    const save = document.getElementById('save')!;
    const onSave = vi.fn();
    save.addEventListener('click', onSave);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: 'm', code: 'KeyM', ctrlKey: true, altKey: true });
    expect(document.getElementById('suape-click-hints-root')).toBeNull();
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });

    const root = document.getElementById('suape-click-hints-root')!;
    expect(root.hidden).toBe(false);
    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent)).toEqual(
      expect.arrayContaining(['ED1', 'ED2', 'SA', 'BC', 'EN', 'FP']),
    );
    expect(document.querySelectorAll('.suape-click-hint[data-code="IG"]').length).toBe(0);

    const lateButton = document.createElement('button');
    lateButton.textContent = 'Novo item';
    setRect(lateButton, 180, 80);
    document.body.appendChild(lateButton);
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelector('.suape-click-hint[data-code="NI"]')).toBeTruthy();

    fireEvent.keyDown(document, { key: 's' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(document.querySelector('.suape-click-hint[data-code="ED1"]')).toHaveClass('suape-click-hint-hidden');
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(root.hidden).toBe(true);

    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'b' });
    fireEvent.keyDown(document, { key: 'c' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(document.activeElement).toBe(document.getElementById('search'));

    const regularKey = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true });
    document.dispatchEvent(regularKey);
    expect(regularKey.defaultPrevented).toBe(false);

    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(root.hidden).toBe(true);
  });

  it('abre links em uma nova aba com Ctrl+Enter e mantém Enter na aba atual', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    document.body.innerHTML = '<a id="details" href="https://example.com/detalhes">Detalhes</a>';
    const link = document.getElementById('details')!;
    setRect(link, 20, 20);
    const onClick = vi.fn();
    link.addEventListener('click', (event) => {
      event.preventDefault();
      onClick();
    });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(window);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'd' });
    fireEvent.keyDown(document, { key: 'e' });
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true });

    expect(openSpy).toHaveBeenCalledWith('https://example.com/detalhes', '_blank', 'noopener,noreferrer');
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'd' });
    fireEvent.keyDown(document, { key: 'e' });
    fireEvent.keyDown(document, { key: 'Enter' });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('abre links com elementos filhos e atalho digitado mantendo Ctrl pressionado em nova aba', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    document.body.innerHTML = `
      <a id="process-link" href="/processo_eletronico/processo/498930/">
        <i class="icon" style="cursor: pointer;"></i>
        <span class="label" style="cursor: pointer;">Processo</span>
      </a>
      <button id="action-btn">Executar</button>
    `;

    const link = document.getElementById('process-link')!;
    setRect(link, 20, 20);
    const btn = document.getElementById('action-btn')!;
    setRect(btn, 20, 80);

    const sendMessageMock = vi.fn((_message: any, callback?: (response: any) => void) => {
      callback?.({ ok: true, tabId: 101 });
    });
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: sendMessageMock,
      },
    });

    window.eval(contentScript);

    // Usuário abre com Ctrl+;
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });

    // Digita "PR" mesmo mantendo o Ctrl pressionado!
    fireEvent.keyDown(document, { key: 'p', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'r', ctrlKey: true });

    // Pressiona Ctrl+Enter
    fireEvent.keyDown(document, { key: 'Enter', code: 'Enter', ctrlKey: true });

    expect(sendMessageMock).toHaveBeenCalledWith(
      {
        source: 'suape-click-hints',
        type: 'open-new-tab',
        url: expect.stringMatching(/\/processo_eletronico\/processo\/498930\/$/),
      },
      expect.any(Function),
    );

    // Agora testa botão com Ctrl+Enter disparando MouseEvent com ctrlKey: true
    let clickedCtrlKey = false;
    btn.addEventListener('click', (event: MouseEvent) => {
      clickedCtrlKey = event.ctrlKey;
    });

    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'e', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'x', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Enter', code: 'Enter', ctrlKey: true });

    expect(clickedCtrlKey).toBe(true);
  });

  it('gera uma única dica para o badge SUAP com filhos que herdam o cursor e aciona o botão', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();
    document.body.innerHTML = `
      <span id="badge" class="suape-process-id-badge" role="button" tabindex="0" style="cursor: pointer;">
        <span id="hash" style="cursor: pointer;">#</span>
        <span id="number" style="cursor: pointer;">463799</span>
      </span>
    `;
    const badge = document.getElementById('badge')!;
    setRect(badge, 20, 20, 80, 28);
    setRect(document.getElementById('hash')!, 24, 20, 12, 28);
    setRect(document.getElementById('number')!, 36, 20, 60, 28);
    const onCopy = vi.fn();
    badge.addEventListener('click', onCopy);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent)).toEqual(['46']);
    fireEvent.keyDown(document, { key: '4' });
    fireEvent.keyDown(document, { key: '6' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('mantém uma dica no combobox Select2 e uma no botão independente de limpar', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();
    document.body.innerHTML = `
      <span id="selection" class="select2-selection" role="combobox" tabindex="0" style="cursor: pointer;">
        <span id="value" class="select2-selection__rendered" role="textbox" aria-readonly="true" style="cursor: pointer;">
          <span id="clear" role="button" aria-label="Limpar" style="cursor: pointer;"></span>
          <span id="placeholder" style="cursor: pointer;">Escolha uma opção</span>
        </span>
        <span id="arrow" role="presentation" style="cursor: pointer;"></span>
      </span>
    `;
    setRect(document.getElementById('selection')!, 20, 20, 200, 36);
    setRect(document.getElementById('value')!, 24, 22, 190, 32);
    setRect(document.getElementById('clear')!, 190, 26, 20, 20);
    setRect(document.getElementById('placeholder')!, 28, 26, 140, 20);
    setRect(document.getElementById('arrow')!, 212, 26, 8, 20);
    const onClear = vi.fn();
    document.getElementById('clear')!.addEventListener('click', onClear);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });
    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent)).toEqual(['EO', 'LI']);
    fireEvent.keyDown(document, { key: 'l' });
    fireEvent.keyDown(document, { key: 'i' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('mostra uma dica para links com o mesmo destino quando as áreas se sobrepõem e ativa o representante visual', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    const duplicateDestination = new URL('/processo/1', window.location.href).href;
    document.body.innerHTML = `
      <a id="first" href="/processo/1">Detalhes</a>
      <a id="duplicate" href="${duplicateDestination}">Detalhes</a>
    `;
    const first = document.getElementById('first')!;
    const duplicate = document.getElementById('duplicate')!;
    setRect(first, 20, 20, 100, 28);
    setRect(duplicate, 24, 21, 90, 28);
    const firstClick = vi.fn((event: MouseEvent) => event.preventDefault());
    const duplicateClick = vi.fn((event: MouseEvent) => event.preventDefault());
    first.addEventListener('click', firstClick);
    duplicate.addEventListener('click', duplicateClick);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });

    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent)).toEqual(['DE']);
    fireEvent.keyDown(document, { key: 'd' });
    fireEvent.keyDown(document, { key: 'e' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(firstClick).toHaveBeenCalledTimes(1);
    expect(duplicateClick).not.toHaveBeenCalled();
  });

  it('mantém dicas separadas para links iguais em áreas distintas e para destinos diferentes sobrepostos', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    const repeatedDestination = new URL('/processo/1', window.location.href).href;
    document.body.innerHTML = `
      <a id="same-near" href="/processo/1">Detalhes</a>
      <a id="same-far" href="${repeatedDestination}">Detalhes</a>
      <a id="different" href="/processo/2">Detalhes</a>
    `;
    setRect(document.getElementById('same-near')!, 20, 20, 100, 28);
    setRect(document.getElementById('same-far')!, 250, 20, 100, 28);
    setRect(document.getElementById('different')!, 24, 21, 90, 28);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });

    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent).sort()).toEqual(['DE1', 'DE2', 'DE3']);
  });

  it('considera o fragmento parte do destino ao agrupar links', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    installGeometry();

    document.body.innerHTML = `
      <a id="section-one" href="#section-one">Detalhes</a>
      <a id="section-two" href="#section-two">Detalhes</a>
    `;
    setRect(document.getElementById('section-one')!, 20, 20, 100, 28);
    setRect(document.getElementById('section-two')!, 24, 21, 90, 28);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Semicolon', ctrlKey: true });

    expect(Array.from(document.querySelectorAll('.suape-click-hint')).map((hint) => hint.textContent)).toEqual(['DE1', 'DE2']);
  });

  it('abre em aba que já estava aberta quando a extensão foi atualizada', () => {
    vi.stubGlobal('chrome', {
      runtime: {
        getManifest: () => {
          throw new Error('Extension context invalidated.');
        },
      },
    });
    installGeometry();
    document.body.innerHTML = '<button id="save">Salvar edital</button>';
    setRect(document.getElementById('save')!, 20, 20);

    window.eval(contentScript);
    fireEvent.keyDown(document, { key: ';', code: 'Slash', ctrlKey: true });

    const root = document.getElementById('suape-click-hints-root');
    expect(root?.hidden).toBe(false);
    expect(document.querySelector('.suape-click-hint')?.textContent).toBe('SE');
  });
});
