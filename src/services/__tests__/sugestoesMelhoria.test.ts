import { beforeEach, describe, expect, it, vi } from 'vitest';

const insertSpy = vi.fn();
const uploadSpy = vi.fn();
const removeSpy = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'user-1' } } })) },
    storage: { from: vi.fn(() => ({ upload: uploadSpy, remove: removeSpy })) },
    from: vi.fn(() => ({
      insert: (row: unknown) => {
        insertSpy(row);
        return { select: () => ({ single: async () => insertSpy.mock.results.at(-1)?.value ?? { data: row, error: null } }) };
      },
    })),
  },
}));

import {
  buildCapturaPath,
  contarPorStatus,
  enviarSugestao,
  validarNovaSugestao,
} from '@/services/sugestoesMelhoria';

const imagem = (type: string, size = 1000) => ({ type, size }) as File;

describe('sugestoes de melhoria', () => {
  beforeEach(() => {
    insertSpy.mockReset();
    uploadSpy.mockReset().mockResolvedValue({ error: null });
    removeSpy.mockReset();
  });

  it('valida descricao e captura', () => {
    expect(validarNovaSugestao({ descricao: '  oi ' })).toMatch(/mais de detalhe/);
    expect(validarNovaSugestao({ descricao: 'x'.repeat(4001) })).toMatch(/até 4000/);
    expect(validarNovaSugestao({ descricao: 'Melhorar o filtro' })).toBeNull();
    expect(validarNovaSugestao({ descricao: 'Melhorar o filtro', captura: imagem('application/pdf') })).toMatch(/JPG, PNG ou WEBP/);
    expect(validarNovaSugestao({ descricao: 'Melhorar o filtro', captura: imagem('image/png', 6 * 1024 * 1024) })).toMatch(/5 MB/);
    expect(validarNovaSugestao({ descricao: 'Melhorar o filtro', captura: imagem('image/webp') })).toBeNull();
  });

  it('guarda a captura na pasta do proprio usuario', () => {
    expect(buildCapturaPath('user-1', 'image/jpeg', 'abc')).toBe('user-1/abc.jpg');
    expect(() => buildCapturaPath('user-1', 'image/gif')).toThrow();
  });

  it('envia com pagina de origem e sem status (o banco define)', async () => {
    await enviarSugestao({ tipo: 'problema', descricao: '  Botão não responde  ', paginaPath: '/empenhos', paginaNome: 'Empenhos' });
    const row = insertSpy.mock.calls[0][0];
    expect(row).toMatchObject({ user_id: 'user-1', tipo: 'problema', descricao: 'Botão não responde', pagina_path: '/empenhos', pagina_nome: 'Empenhos', captura_path: null });
    expect(row).not.toHaveProperty('status');
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('sobe a captura antes e a remove se o registro falhar', async () => {
    insertSpy.mockReturnValueOnce({ data: null, error: { message: 'falhou' } });
    await expect(
      enviarSugestao({ tipo: 'ideia', descricao: 'Ideia com imagem', captura: imagem('image/png') }),
    ).rejects.toThrow('falhou');
    const path = uploadSpy.mock.calls[0][0] as string;
    expect(path).toMatch(/^user-1\/.+\.png$/);
    expect(removeSpy).toHaveBeenCalledWith([path]);
  });

  it('conta por status', () => {
    expect(contarPorStatus([{ status: 'recebida' }, { status: 'feita' }, { status: 'recebida' }])).toEqual({ recebida: 2, em_analise: 0, feita: 1 });
  });
});
