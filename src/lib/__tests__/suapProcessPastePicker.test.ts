import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

describe('Suape - Menu de Colagem Inteligente Alt+V (suapProcessPastePicker)', () => {
  const pasteScript = readFileSync(extensionFixturePath('process-paste-picker.js'), 'utf8');
  const pasteCss = readFileSync(extensionFixturePath('process-paste-picker.css'), 'utf8');
  const manifest = JSON.parse(readFileSync(extensionFixturePath('manifest.json'), 'utf8'));

  beforeEach(() => {
    document.body.innerHTML = '';
    delete (window as unknown as { __suapeProcessPastePickerLoaded?: boolean }).__suapeProcessPastePickerLoaded;
    delete (window as unknown as { __suapeProcessPastePicker?: unknown }).__suapeProcessPastePicker;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('declara o comando Alt+V e o content script dos sites de trabalho com all_frames no manifest.json', () => {
    expect(manifest.commands?.['open-process-paste']).toEqual({
      suggested_key: {
        default: 'Alt+V',
      },
      description: expect.stringContaining('Alt+V'),
    });

    const pickerEntry = manifest.content_scripts.find(
      (entry: { js: string[] }) => entry.js?.includes('process-paste-picker.js')
    );
    expect(pickerEntry).toBeDefined();
    // Carregamento híbrido: pré-carregado só nos sites de trabalho; nos demais o Alt+V injeta o menu sob demanda.
    expect(pickerEntry.matches).not.toContain('<all_urls>');
    expect(pickerEntry.matches).toEqual(expect.arrayContaining(['https://suap.ifrn.edu.br/*', 'https://siafi.tesouro.gov.br/*']));
    expect(pickerEntry.css).toContain('process-paste-picker.css');
    expect(pickerEntry.all_frames).toBe(true);
    expect(pickerEntry.run_at).toBe('document_idle');
  });

  it('possui classes e estilos essenciais no CSS', () => {
    expect(pasteCss).toContain('#suape-paste-overlay');
    expect(pasteCss).toContain('#suape-paste-modal');
    expect(pasteCss).toContain('.suape-paste-header');
    expect(pasteCss).toContain('.suape-paste-group-header');
    expect(pasteCss).toContain('.suape-paste-group-index');
    expect(pasteCss).toContain('.suape-paste-item');
    expect(pasteCss).toContain('.suape-paste-selected');
    expect(pasteCss).toContain('.suape-paste-toast');
  });

  it('extrai apenas campos identificados e descarta rigorosamente campos vazios ou nulos', () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { extractIdentifiedFields: (data: unknown) => Array<{ label: string; value: string; category: string }> } }).__suapeProcessPastePicker;

    const mockProcess = {
      suapId: '495256',
      processNumber: '23035.002581.2026-60',
      process: {
        numProcesso: '23035.002581.2026-60',
        suapId: '495256',
        caixa: 'Caixa de Entrada',
        beneficiario: 'Empresa Fornecedora LTDA',
        cpfCnpj: '12.345.678/0001-90',
        assunto: 'Fornecimento de materiais de TI',
        dadosCompletos: {
          val_nf: 'R$ 15.420,00',
          ns_numero: '2026NS000123',
          contrato_numero: '15/2024',
          // Campos vazios intencionais que NÃO devem aparecer
          campo_vazio: '',
          campo_hifen: '-',
          campo_nulo: null,
          campo_undefined: undefined,
          notas_fiscais: [
            { numero: '10234', data_emissao: '12/01/2026', valor: 'R$ 15.420,00' },
            { numero: '', data_emissao: '-', valor: null }, // Nota fiscal vazia deve ser descartada
          ],
          dados_bancarios: {
            banco: '001 - Banco do Brasil',
            agencia: '1234-5',
            conta: '98765-4',
            chave_pix: 'contato@fornecedora.com.br',
          },
          empenhos: ['2026NE000111', '2026NE000112'],
          retencoes_tributarias: {
            optante_simples_nacional: true,
            iss: 'R$ 308,40',
            inss: '', // Vazio, não deve aparecer
            ir: null,  // Nulo, não deve aparecer
          },
          workflow: {
            concluido: true,
            nsNumero: '2026NS000123',
            concluidoEm: '15/01/2026',
            concluidoPor: 'Servidor Responsável',
          },
        },
      },
    };

    const fields = api.extractIdentifiedFields(mockProcess);

    // Campos válidos esperados
    const labels = fields.map((f) => f.label);
    const values = fields.map((f) => f.value);

    expect(labels).toContain('Processo');
    expect(values).toContain('23035.002581.2026-60');

    expect(labels).toContain('SUAP ID');
    expect(values).toContain('495256');

    expect(labels).toContain('Beneficiário / Nome');
    expect(values).toContain('Empresa Fornecedora LTDA');

    expect(labels).toContain('CPF / CNPJ');
    expect(values).toContain('12.345.678/0001-90');

    expect(labels).toContain('Valor Total');
    expect(values).toContain('R$ 15.420,00');

    expect(labels).toContain('Nota Fiscal');
    expect(values).toContain('10234');

    expect(labels).toContain('Banco');
    expect(values).toContain('001 - Banco do Brasil');

    expect(labels).toContain('Empenho 1');
    expect(values).toContain('2026NE000111');

    expect(labels).toContain('Empenho 2');
    expect(values).toContain('2026NE000112');

    expect(labels).toContain('Todos os Empenhos');
    expect(values).toContain('2026NE000111, 2026NE000112');

    expect(labels).toContain('Regime Tributário');
    expect(values).toContain('Optante pelo Simples Nacional');

    expect(labels).toContain('ISS');
    expect(values).toContain('R$ 308,40');

    // Verifica que NENHUM campo vazio, hífen ou nulo passou
    fields.forEach((f) => {
      expect(f.value.trim()).not.toBe('');
      expect(f.value).not.toBe('-');
      expect(f.value).not.toBe('null');
      expect(f.value).not.toBe('undefined');
      expect(f.value).not.toBe('NaN');
    });

    expect(labels).not.toContain('INSS');
    expect(labels).not.toContain('IR');
  });

  it('organiza múltiplos processos agrupados: primeiro todos os dados de um, depois do outro', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    // Configura mock de 2 processos abertos no storage
    const proc1 = {
      suapId: '495256',
      processNumber: '23035.002581.2026-60',
      activeAt: 2000,
      process: {
        numProcesso: '23035.002581.2026-60',
        suapId: '495256',
        beneficiario: 'Alpha Servicos',
        cpfCnpj: '11.111.111/0001-11',
      },
    };

    const proc2 = {
      suapId: '495257',
      processNumber: '23035.002582.2026-60',
      activeAt: 1000,
      process: {
        numProcesso: '23035.002582.2026-60',
        suapId: '495257',
        beneficiario: 'Beta Comercio',
        cpfCnpj: '22.222.222/0001-22',
      },
    };

    const chromeStorageMock = {
      local: {
        get: vi.fn((keys: unknown, callback: (data: unknown) => void) => {
          callback({
            suape_active_processes: {
              tab_1: proc1,
              tab_2: proc2,
            },
          });
        }),
      },
    };

    (window as unknown as { chrome: unknown }).chrome = {
      storage: chromeStorageMock,
      runtime: {
        sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => {
          cb({ ok: true, processes: [proc1, proc2] });
        }),
      },
    };

    await api.openPicker();

    const overlay = document.getElementById('suape-paste-overlay');
    expect(overlay).not.toBeNull();

    const groups = overlay?.querySelectorAll('.suape-paste-group');
    expect(groups?.length).toBe(2);

    // Primeiro grupo: PROCESSO 1
    const group1 = groups?.[0];
    expect(group1?.querySelector('.suape-paste-group-index')?.textContent).toBe('PROCESSO 1');
    expect(group1?.querySelector('.suape-paste-group-title')?.textContent).toBe('23035.002581.2026-60');
    expect(group1?.textContent).toContain('Alpha Servicos');
    expect(group1?.textContent).toContain('11.111.111/0001-11');
    // Não deve conter dados do processo 2 no grupo 1
    expect(group1?.textContent).not.toContain('Beta Comercio');

    // Segundo grupo: PROCESSO 2
    const group2 = groups?.[1];
    expect(group2?.querySelector('.suape-paste-group-index')?.textContent).toBe('PROCESSO 2');
    expect(group2?.querySelector('.suape-paste-group-title')?.textContent).toBe('23035.002582.2026-60');
    expect(group2?.textContent).toContain('Beta Comercio');
    expect(group2?.textContent).toContain('22.222.222/0001-22');
    // Não deve conter dados do processo 1 no grupo 2
    expect(group2?.textContent).not.toContain('Alpha Servicos');

    api.closePicker();
    expect(document.getElementById('suape-paste-overlay')).toBeNull();
  });

  it('cola o valor no campo de texto em foco e fecha com Enter', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    // Campo de texto de teste
    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'Prefixo: ';
    document.body.appendChild(input);
    input.focus();
    input.setSelectionRange(9, 9);

    const proc = {
      suapId: '495256',
      processNumber: '23035.002581.2026-60',
      process: {
        numProcesso: '23035.002581.2026-60',
        suapId: '495256',
        cpfCnpj: '12.345.678/0001-90',
      },
    };

    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => {
          cb({ ok: true, processes: [proc] });
        }),
      },
    };

    await api.openPicker();

    // Campo de destino não pode receber nenhum evento do Enter usado no menu
    const enterSeenByField = vi.fn();
    input.addEventListener('keydown', enterSeenByField);
    input.addEventListener('keypress', enterSeenByField);
    input.addEventListener('keyup', enterSeenByField);

    // Simula tecla Enter no primeiro item (Processo: 23035.002581.2026-60)
    const searchInput = document.querySelector('.suape-paste-search-input') as HTMLInputElement;
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    // Enquanto a tecla está pressionada nada é colado e o foco não sai do menu
    expect(input.value).toBe('Prefixo: ');
    expect(document.getElementById('suape-paste-overlay')).not.toBeNull();

    const keyup = new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
    (document.activeElement ?? document).dispatchEvent(keyup);

    // O valor deve ter sido inserido no input
    expect(input.value).toBe('Prefixo: 23035.002581.2026-60');
    // O modal deve ter sido fechado
    expect(document.getElementById('suape-paste-overlay')).toBeNull();
    // O keyup foi consumido pelo menu e não chegou ao campo de destino
    expect(keyup.defaultPrevented).toBe(true);
    expect(enterSeenByField).not.toHaveBeenCalled();
  });

  it('cola com Enter mesmo se o keyup não chegar (fallback por tempo)', async () => {
    vi.useFakeTimers();
    try {
      window.eval(pasteScript);
      const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void> } }).__suapeProcessPastePicker;

      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();

      (window as unknown as { chrome: unknown }).chrome = {
        runtime: {
          sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => {
            cb({ ok: true, processes: [{ suapId: '1', processNumber: '23035.000001.2026-01', process: { numProcesso: '23035.000001.2026-01' } }] });
          }),
        },
      };

      await api.openPicker();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      // Tecla mantida pressionada (auto-repeat) não cola de novo
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
      expect(input.value).toBe('');

      vi.advanceTimersByTime(600);
      expect(input.value).toBe('23035.000001.2026-01');
      expect(document.getElementById('suape-paste-overlay')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('o comando Alt+V do Chrome não abre o menu em frame que não tem o foco', () => {
    let onMessage: ((message: unknown) => void) | undefined;
    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        onMessage: { addListener: (cb: (message: unknown) => void) => { onMessage = cb; } },
        sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => cb({ ok: true, processes: [] })),
      },
    };
    window.eval(pasteScript);

    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    iframe.focus();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => iframe });
    try {
      onMessage?.({ action: 'open-process-paste' });
      expect(document.getElementById('suape-paste-overlay')).toBeNull();
    } finally {
      delete (document as unknown as { activeElement?: unknown }).activeElement;
      hasFocus.mockRestore();
    }

    // Com o foco num campo deste frame, o comando abre o menu normalmente
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    onMessage?.({ action: 'open-process-paste' });
    expect(document.getElementById('suape-paste-overlay')).not.toBeNull();
    (window as unknown as { __suapeProcessPastePicker: { closePicker: () => void } }).__suapeProcessPastePicker.closePicker();
  });

  it('filtra itens em tempo real ao digitar na busca', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    const proc = {
      suapId: '495256',
      processNumber: '23035.002581.2026-60',
      process: {
        numProcesso: '23035.002581.2026-60',
        suapId: '495256',
        beneficiario: 'Empresa Alpha',
        cpfCnpj: '12.345.678/0001-90',
      },
    };

    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => {
          cb({ ok: true, processes: [proc] });
        }),
      },
    };

    await api.openPicker();

    const searchInput = document.querySelector('.suape-paste-search-input') as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    // Digita "cnpj"
    searchInput.value = 'cnpj';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));

    const visibleItems = document.querySelectorAll('.suape-paste-item');
    expect(visibleItems.length).toBe(1);
    expect(visibleItems[0].textContent).toContain('12.345.678/0001-90');

    api.closePicker();
  });

  it('identifica os processos vindos de outro perfil do Chrome', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    (window as unknown as { chrome: unknown }).chrome = {
      runtime: {
        sendMessage: vi.fn((_msg: unknown, cb: (res: unknown) => void) => {
          cb({
            ok: true,
            processes: [
              { suapId: '1', processNumber: '23035.000001.2026-01', process: { cpfCnpj: '111.111.111-11' } },
              { suapId: '2', processNumber: '23035.000002.2026-02', process: { cpfCnpj: '222.222.222-22' }, remote: true },
            ],
          });
        }),
      },
    };

    await api.openPicker();

    const headers = Array.from(document.querySelectorAll('.suape-paste-group-header'));
    expect(headers).toHaveLength(2);
    expect(headers[0].querySelector('.suape-paste-group-remote')).toBeNull();
    expect(headers[1].querySelector('.suape-paste-group-remote')?.textContent).toBe('outro perfil');
    expect(pasteCss).toContain('.suape-paste-group-remote');

    api.closePicker();
  });

  describe('processos de outros perfis', () => {
    const remoteProc = {
      suapId: '495256',
      processNumber: '23035.002581.2026-60',
      remote: true,
      process: { numProcesso: '23035.002581.2026-60', suapId: '495256', cpfCnpj: '12.345.678/0001-90' },
    };
    const localProc = {
      suapId: '111',
      processNumber: '23035.000001.2026-11',
      process: { numProcesso: '23035.000001.2026-11', suapId: '111', cpfCnpj: '11.111.111/0001-11' },
    };

    function openWith(remoteResponse: unknown) {
      const sendMessage = vi.fn((message: { type: string }, callback: (res: unknown) => void) => {
        callback(message.type === 'get-remote-processes' ? remoteResponse : { ok: true, processes: [localProc] });
      });
      (window as unknown as { chrome: unknown }).chrome = { runtime: { sendMessage } };
      window.eval(pasteScript);
      const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void> } }).__suapeProcessPastePicker;
      return { api, sendMessage };
    }
    const note = () => document.querySelector('.suape-paste-remote-note') as HTMLElement;
    const groups = () => document.querySelectorAll('.suape-paste-group');

    it('mostra primeiro os processos deste perfil e acrescenta os de outros perfis em seguida', async () => {
      const { api, sendMessage } = openWith({ ok: true, processes: [remoteProc], remote: { status: 'ok' } });
      await api.openPicker();

      expect(sendMessage.mock.calls[0][0]).toMatchObject({ type: 'get-active-processes', includeRemote: false });
      expect(sendMessage.mock.calls[1][0]).toMatchObject({ type: 'get-remote-processes' });
      expect(groups()).toHaveLength(2);
      expect(document.querySelectorAll('.suape-paste-group-remote')).toHaveLength(1);
      expect(note().hidden).toBe(true);
    });

    it('explica por que nenhum processo de outro perfil apareceu', async () => {
      const cases: Array<[unknown, string]> = [
        [{ ok: true, processes: [], remote: { status: 'sem-sessao' } }, 'entre no SIAGES pelo popup'],
        [{ ok: true, processes: [], remote: { status: 'erro', error: 'Tempo esgotado' } }, 'Tempo esgotado'],
        [{ ok: true, processes: [], remote: { status: 'ok' } }, 'nenhum processo aberto'],
      ];
      for (const [response, text] of cases) {
        document.body.innerHTML = '';
        delete (window as unknown as { __suapeProcessPastePickerLoaded?: boolean }).__suapeProcessPastePickerLoaded;
        const { api } = openWith(response);
        await api.openPicker();
        expect(note().hidden).toBe(false);
        expect(note().textContent).toContain(text);
        (document.querySelector('.suape-paste-close-btn') as HTMLButtonElement).click();
      }
    });

    it('ordena do processo aberto mais recentemente para o mais antigo, misturando perfis', async () => {
      const older = { ...localProc, openedAt: 1000 };
      const newerRemote = { ...remoteProc, openedAt: 2000 };
      const sendMessage = vi.fn((message: { type: string }, callback: (res: unknown) => void) => {
        callback(message.type === 'get-remote-processes'
          ? { ok: true, processes: [newerRemote], remote: { status: 'ok' } }
          : { ok: true, processes: [older] });
      });
      (window as unknown as { chrome: unknown }).chrome = { runtime: { sendMessage } };
      window.eval(pasteScript);
      const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void> } }).__suapeProcessPastePicker;
      await api.openPicker();

      const numbers = Array.from(document.querySelectorAll('.suape-paste-group')).map((group) => group.textContent);
      expect(numbers[0]).toContain('23035.002581.2026-60');
      expect(numbers[1]).toContain('23035.000001.2026-11');
    });

    it('não duplica um processo que já está aberto neste perfil', async () => {
      const { api } = openWith({ ok: true, processes: [{ ...localProc, remote: true }], remote: { status: 'ok' } });
      await api.openPicker();
      expect(groups()).toHaveLength(1);
    });

    it('exibe skeleton enquanto consulta outros perfis para não trocar o processo exibido', async () => {
      let resolveRemote: ((res: unknown) => void) | null = null;
      const sendMessage = vi.fn((message: { type: string }, callback: (res: unknown) => void) => {
        if (message.type === 'get-remote-processes') {
          resolveRemote = callback;
        } else {
          callback({ ok: true, processes: [{ ...localProc, openedAt: 1000 }] });
        }
      });
      (window as unknown as { chrome: unknown }).chrome = { runtime: { sendMessage } };
      window.eval(pasteScript);
      const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void> } }).__suapeProcessPastePicker;

      await api.openPicker();

      expect(document.querySelector('.suape-paste-skeleton')).not.toBeNull();
      expect(groups()).toHaveLength(0);

      resolveRemote!({ ok: true, processes: [{ ...remoteProc, openedAt: 2000 }], remote: { status: 'ok' } });

      expect(document.querySelector('.suape-paste-skeleton')).toBeNull();
      expect(groups()).toHaveLength(2);
      expect(groups()[0].textContent).toContain('23035.002581.2026-60');
    });

    it('permite mostrar apenas os processos deste perfil enquanto a consulta remota ainda carrega', async () => {
      const sendMessage = vi.fn((message: { type: string }, callback: (res: unknown) => void) => {
        if (message.type !== 'get-remote-processes') {
          callback({ ok: true, processes: [{ ...localProc, openedAt: 1000 }] });
        }
      });
      (window as unknown as { chrome: unknown }).chrome = { runtime: { sendMessage } };
      window.eval(pasteScript);
      const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void> } }).__suapeProcessPastePicker;

      await api.openPicker();
      expect(document.querySelector('.suape-paste-skeleton')).not.toBeNull();

      (document.querySelector('.suape-paste-skip-remote-btn') as HTMLButtonElement).click();

      expect(document.querySelector('.suape-paste-skeleton')).toBeNull();
      expect(groups()).toHaveLength(1);
      expect(groups()[0].textContent).toContain('23035.000001.2026-11');
    });
  });

  it('fecha o menu com a tecla Escape sem alterar o campo de texto', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    const input = document.createElement('input');
    input.value = 'inalterado';
    document.body.appendChild(input);
    input.focus();

    await api.openPicker();
    expect(document.getElementById('suape-paste-overlay')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(document.getElementById('suape-paste-overlay')).toBeNull();
    expect(input.value).toBe('inalterado');
  });

  it('detecta dados diretamente da página do SUAP e das linhas do painel lateral quando mensagens de background não respondem', async () => {
    window.eval(pasteScript);
    const api = (window as unknown as { __suapeProcessPastePicker: { openPicker: () => Promise<void>; closePicker: () => void } }).__suapeProcessPastePicker;

    // Simula estar na página do SUAP
    delete (window as unknown as { location: unknown }).location;
    (window as unknown as { location: unknown }).location = {
      pathname: '/processo_eletronico/processo/495256/',
      href: 'https://suap.ifrn.edu.br/processo_eletronico/processo/495256/',
    };

    // Insere o card da barra lateral exatamente como o usuário viu no print
    const toolkit = document.createElement('div');
    toolkit.id = 'siages-suap-toolkit';
    toolkit.innerHTML = `
      <div class="suape-data-row">
        <span>Processo</span>
        <span class="suape-data-value suape-mono">23035.002581.2026-60</span>
        <button class="suape-copy">⧉</button>
      </div>
      <div class="suape-data-row">
        <span>SUAP ID</span>
        <span class="suape-data-value suape-mono">495256</span>
        <button class="suape-copy">⧉</button>
      </div>
    `;
    document.body.appendChild(toolkit);

    // Adiciona elementos nativos da página do SUAP com Interessado e Assunto
    const nativeTable = document.createElement('table');
    nativeTable.innerHTML = `
      <tr><th>Interessado:</th><td>EMPRESA EXEMPLO LTDA (CNPJ: 12.345.678/0001-90)</td></tr>
      <tr><th>Assunto:</th><td>Pagamento de prestação de serviços de apoio</td></tr>
    `;
    document.body.appendChild(nativeTable);

    // Sem chrome.runtime ou storage respondendo
    (window as unknown as { chrome: unknown }).chrome = {
      storage: { local: { get: vi.fn((_keys, cb) => cb({})) } },
      runtime: { sendMessage: vi.fn((_msg, cb) => cb({ ok: false })) },
    };

    await api.openPicker();

    const overlay = document.getElementById('suape-paste-overlay');
    expect(overlay).not.toBeNull();

    const text = overlay?.textContent || '';
    expect(text).toContain('23035.002581.2026-60');
    expect(text).toContain('495256');
    expect(text).toContain('EMPRESA EXEMPLO LTDA');
    expect(text).toContain('12.345.678/0001-90');
    expect(text).toContain('Pagamento de prestação de serviços de apoio');

    api.closePicker();
  });
});
