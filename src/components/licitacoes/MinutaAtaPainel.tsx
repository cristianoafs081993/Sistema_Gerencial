import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileSignature, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { MinutaEditorDialog, type MinutaEditavel } from '@/components/licitacoes/MinutaEditorDialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { formatCnpjCpf, type MinutaAtaFornecedor, type MinutaAtaItemFonte } from '@/lib/ataRegistroPrecosMinuta';
import { docxParaHtml } from '@/lib/docxParaHtml';
import { formatarNumeroPregao } from '@/lib/pregaoNumero';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';
import { fornecedoresDaAta, montarMinutasAta, type MinutaAtaArquivo } from '@/services/minutasAtaRegistroPrecos';

function minutaEditavel({ nome, bytes, dados }: MinutaAtaArquivo): MinutaEditavel {
  const html = docxParaHtml(bytes);
  const pregao = formatarNumeroPregao(dados.pregao.numeroCompra, dados.pregao.anoCompra);
  return {
    chave: dados.fornecedor.ni,
    rotulo: dados.fornecedor.nome,
    titulo: `Ata de registro de preços ${dados.numeroAta} — ${dados.fornecedor.nome}`,
    html,
    nomeArquivo: nome,
    assunto: `Ata de Registro de Preços ${dados.numeroAta} - Pregão ${pregao} - ${dados.fornecedor.nome}`.slice(0, 200),
    aviso: 'O número da ata é uma sugestão do SIAGES: confira antes de usar.',
    original: { html, bytes },
  };
}

/** Escolha dos fornecedores e geração das atas (modelo da AGU), uma por fornecedor marcado. */
export function MinutaAtaPainel({ pregao, itens }: { pregao: LicitacaoPncpRow; itens: MinutaAtaItemFonte[] }) {
  const fornecedores = useMemo(() => fornecedoresDaAta(pregao, itens), [pregao, itens]);
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const [minutas, setMinutas] = useState<MinutaEditavel[]>([]);
  // Números de ata já dados nesta geração: regerar uma minuta mantém o número dela.
  const [arquivos, setArquivos] = useState<MinutaAtaArquivo[]>([]);
  const selecionados = fornecedores.filter((f) => !desmarcados.has(f.ni));

  const gerar = useMutation({
    mutationFn: (lista: MinutaAtaFornecedor[]) => montarMinutasAta(pregao, lista),
    onSuccess: (gerados) => {
      const semCadastro = gerados.filter((g) => !g.dados.fornecedor.cadastro).length;
      if (semCadastro) toast.warning(`Não foi possível consultar a Receita para ${semCadastro} fornecedor(es); endereço, contatos e representante ficaram para preencher.`);
      setArquivos(gerados);
      setMinutas(gerados.map(minutaEditavel));
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar a ata.'),
  });

  const alternar = (ni: string, marcado: boolean) => setDesmarcados((atual) => {
    const novo = new Set(atual);
    if (marcado) novo.delete(ni);
    else novo.add(ni);
    return novo;
  });

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <span className="text-xs font-medium">Fornecedores (uma ata para cada)</span>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border p-1">
          {fornecedores.map((f) => (
            <li key={f.ni}>
              <label htmlFor={`minuta-ata-fornecedor-${f.ni}`} className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Checkbox id={`minuta-ata-fornecedor-${f.ni}`} className="mt-0.5" checked={!desmarcados.has(f.ni)} onCheckedChange={(v) => alternar(f.ni, v === true)} />
                <span className="min-w-0">
                  <span className="block font-medium text-text-primary">{f.nome}</span>
                  <span className="block text-xs text-muted-foreground">{formatCnpjCpf(f.ni)} · {f.itens.length} item(ns)</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <Button className="gap-2" onClick={() => gerar.mutate(selecionados)} disabled={gerar.isPending || !selecionados.length}>
        {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
        {selecionados.length > 1 ? `Gerar ${selecionados.length} atas` : 'Gerar ata'}
      </Button>
      <MinutaEditorDialog
        minutas={minutas}
        onChange={setMinutas}
        onRegerar={async (atual) => {
          const arquivo = arquivos.find((a) => a.dados.fornecedor.ni === atual.chave);
          if (!arquivo) throw new Error('Fornecedor não encontrado.');
          return minutaEditavel(arquivo);
        }}
        chaveModeloSuap="siages-minuta-ata-suap-modelo"
      />
    </div>
  );
}
