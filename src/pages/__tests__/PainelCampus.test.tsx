import { describe, expect, it } from 'vitest';
import { getScreenForPath } from '@/lib/appScreens';
import { canOpenCampusPanel } from '../PainelCampus';

describe('PainelCampus', () => {
  it('só o escopo PROAD (Reitoria) ou o superadministrador abre o painel de outro campus', () => {
    expect(canOpenCampusPanel({ userCampus: { codigo: '158155' }, isSuperAdmin: false })).toBe(true);
    expect(canOpenCampusPanel({ userCampus: { codigo: '158366' }, isSuperAdmin: true })).toBe(true);
    expect(canOpenCampusPanel({ userCampus: { codigo: '158366' }, isSuperAdmin: false })).toBe(false);
  });

  it('a rota segue a mesma permissão de tela do Dashboard', () => {
    expect(getScreenForPath('/painel-campus/158371')?.id).toBe('dashboard');
  });
});
