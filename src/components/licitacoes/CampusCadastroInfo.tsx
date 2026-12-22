import { useState, type ChangeEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, PenLine, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { formatCnpjCpf } from '@/lib/ataRegistroPrecosMinuta';
import { portariaDoSignatario, type CampusCadastro } from '@/lib/campiCadastro';
import {
  atualizarCampiPelaReceita,
  cadastroDoCampus,
  salvarSignatarioCampus,
  type DadosSignatarioCampus,
} from '@/services/campiCadastro';

const formularioDe = (c: CampusCadastro | null | undefined): DadosSignatarioCampus => ({
  signatarioNome: c?.signatarioNome ?? '',
  signatarioCargo: c?.signatarioCargo ?? '',
  signatarioPortaria: c?.signatarioPortaria ?? '',
  signatarioPortariaData: c?.signatarioPortariaData ?? '',
  signatarioDouData: c?.signatarioDouData ?? '',
  signatarioCpf: c?.signatarioCpf ?? '',
  foroJusticaFederal: c?.foroJusticaFederal ?? '',
});

/**
 * Dados do campus que entram nas minutas (tabela `campi_cadastro`): CNPJ, quem assina pelo campus e a vara
 * da Justiça Federal do foro. O endereço também vem desse cadastro, mas só aparece no documento gerado.
 * Superadmin atualiza CNPJ e endereço de todos os campi pela Receita (BrasilAPI) e edita quem assina.
 */
export function CampusCadastroInfo({ uasg }: { uasg: string | null }) {
  const { isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<DadosSignatarioCampus>(formularioDe(null));
  const cadastro = useQuery({
    queryKey: ['campus-cadastro', uasg],
    queryFn: () => cadastroDoCampus(uasg),
    enabled: Boolean(uasg),
    staleTime: 5 * 60_000,
  });

  const atualizar = useMutation({
    mutationFn: () => atualizarCampiPelaReceita(),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ['campus-cadastro'] });
      toast.success(`Cadastro atualizado pela Receita: ${r.atualizados.length} campus(i) com CNPJ e endereço.`);
      if (r.semFilial.length) toast.warning(`Sem filial encontrada para: ${r.semFilial.join(', ')}.`);
      if (r.filiaisSemCampus.length) {
        toast.info(`Filiais sem campus correspondente: ${r.filiaisSemCampus.map((f) => `${formatCnpjCpf(f.cnpj)} ${f.nomeFantasia ?? ''}`.trim()).join('; ')}.`);
      }
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível atualizar o cadastro dos campi.'),
  });

  const salvar = useMutation({
    mutationFn: () => salvarSignatarioCampus(uasg ?? '', form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['campus-cadastro'] });
      setEditando(false);
      toast.success('Quem assina pelo campus foi gravado. As próximas minutas já saem com esses dados.');
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gravar quem assina pelo campus.'),
  });

  if (!uasg) return null;
  const c = cadastro.data;
  const campo = (chave: keyof DadosSignatarioCampus) => ({
    value: form[chave],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((atual) => ({ ...atual, [chave]: e.target.value })),
  });
  const assinatura = c?.signatarioNome ? [c.signatarioNome, c.signatarioCargo].filter(Boolean).join(', ') : null;

  return (
    <div className="space-y-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {cadastro.isLoading ? (
              'Carregando o cadastro do campus...'
            ) : c ? (
              <>
                Campus nos documentos: <strong className="text-text-primary">{c.nome}</strong> · CNPJ {c.cnpj ? formatCnpjCpf(c.cnpj) : 'não cadastrado'}
                <br />
                Assina: {assinatura ? <strong className="text-text-primary">{assinatura}</strong> : 'não cadastrado'}
                {' · '}Foro: {c.foroJusticaFederal ? <strong className="text-text-primary">Justiça Federal em {c.foroJusticaFederal}</strong> : 'não cadastrado'}
              </>
            ) : (
              'Campus sem cadastro: CNPJ, quem assina e foro ficam para preencher nas minutas.'
            )}
          </span>
        </div>
        {isSuperAdmin ? (
          <div className="flex flex-wrap gap-1">
            {c ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 text-xs"
                aria-expanded={editando}
                onClick={() => {
                  setForm(formularioDe(c));
                  setEditando((aberto) => !aberto);
                }}
                title="Nome, cargo, portaria e CPF de quem assina os contratos pelo campus, e a cidade da Justiça Federal do foro"
              >
                <PenLine className="h-3.5 w-3.5" />
                Quem assina e foro
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => atualizar.mutate()} disabled={atualizar.isPending} title="Consulta as filiais do IFRN na Receita (BrasilAPI) e grava CNPJ e endereço de cada campus">
              {atualizar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Atualizar campi pela Receita
            </Button>
          </div>
        ) : null}
      </div>

      {editando && c ? (
        <form
          className="grid gap-2 border-t border-border pt-2 sm:grid-cols-2"
          aria-label="Quem assina pelo campus e foro"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="signatario-nome" className="text-xs">Nome</Label>
            <Input id="signatario-nome" maxLength={160} {...campo('signatarioNome')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="signatario-cargo" className="text-xs">Cargo</Label>
            <Input id="signatario-cargo" maxLength={160} placeholder="Diretor-Geral do Campus" {...campo('signatarioCargo')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="signatario-portaria" className="text-xs">Portaria de nomeação (número)</Label>
            <Input id="signatario-portaria" maxLength={160} placeholder="1.234/2024-RE/IFRN" {...campo('signatarioPortaria')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="signatario-cpf" className="text-xs">CPF (só os 6 dígitos do meio são gravados)</Label>
            <Input id="signatario-cpf" maxLength={14} placeholder="XXX.456.789-XX" {...campo('signatarioCpf')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="signatario-portaria-data" className="text-xs">Data da portaria</Label>
            <Input id="signatario-portaria-data" type="date" {...campo('signatarioPortariaData')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="signatario-dou-data" className="text-xs">Publicada no DOU em</Label>
            <Input id="signatario-dou-data" type="date" {...campo('signatarioDouData')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="foro-justica-federal" className="text-xs">Cidade da Justiça Federal do foro</Label>
            <Input id="foro-justica-federal" maxLength={80} placeholder="Caicó" {...campo('foroJusticaFederal')} />
          </div>
          <div className="flex items-end justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditando(false)}>Cancelar</Button>
            <Button type="submit" size="sm" disabled={salvar.isPending} className="gap-1">
              {salvar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Gravar
            </Button>
          </div>
          <p className="sm:col-span-2">
            Na minuta: nomeado(a) pela{' '}
            {portariaDoSignatario({
              signatarioPortaria: form.signatarioPortaria,
              signatarioPortariaData: form.signatarioPortariaData,
              signatarioDouData: form.signatarioDouData,
            }) ?? '[portaria de nomeação]'}.
          </p>
        </form>
      ) : null}
    </div>
  );
}
