import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { formatCnpjCpf } from '@/lib/ataRegistroPrecosMinuta';
import { enderecoCampus } from '@/lib/campiCadastro';
import { atualizarCampiPelaReceita, cadastroDoCampus } from '@/services/campiCadastro';

/**
 * CNPJ e endereço do campus que entram nas minutas (tabela `campi_cadastro`).
 * Superadmin atualiza o cadastro de todos os campi pela Receita (BrasilAPI).
 */
export function CampusCadastroInfo({ uasg }: { uasg: string | null }) {
  const { isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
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

  if (!uasg) return null;
  const c = cadastro.data;
  const endereco = enderecoCampus(c);
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <div className="flex items-start gap-2">
        <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {cadastro.isLoading
            ? 'Carregando o cadastro do campus...'
            : c
              ? <>Campus nos documentos: <strong className="text-text-primary">{c.nome}</strong> · CNPJ {c.cnpj ? formatCnpjCpf(c.cnpj) : 'não cadastrado'} · {endereco ?? 'endereço não cadastrado'}</>
              : 'Campus sem cadastro: CNPJ e endereço ficam para preencher nas minutas.'}
        </span>
      </div>
      {isSuperAdmin ? (
        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => atualizar.mutate()} disabled={atualizar.isPending} title="Consulta as filiais do IFRN na Receita (BrasilAPI) e grava CNPJ e endereço de cada campus">
          {atualizar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Atualizar campi pela Receita
        </Button>
      ) : null}
    </div>
  );
}
