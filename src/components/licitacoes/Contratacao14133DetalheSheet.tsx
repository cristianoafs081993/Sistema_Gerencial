import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ExternalLink,
  FileText,
  Loader2,
  Package,
  Scale,
  UserSearch,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDataCurta, formatMoeda, formatQuantidade } from '@/lib/atasSaldoView';
import { buildPncpCompraUrl } from '@/lib/licitacoesPncp';
import {
  formatCnpjCpf,
  type Contratacao14133,
  type ResultadoContratacao14133,
} from '@/lib/contratacoes14133';
import { contratacoes14133Service } from '@/services/contratacoes14133';

interface Contratacao14133DetalheSheetProps {
  contratacao: Contratacao14133 | null;
  onOpenChange: (open: boolean) => void;
  onInspectFornecedor?: (niFornecedor: string) => void;
}

function enquadramentoLabel(enquadramento: Contratacao14133['enquadramentoArt75']): string | null {
  if (enquadramento === 'inciso-i') return 'Art. 75, Inciso I (Obras/Engenharia)';
  if (enquadramento === 'inciso-ii') return 'Art. 75, Inciso II (Compras/Serviços)';
  if (enquadramento === 'outro-amparo') return 'Outro amparo de Dispensa';
  return null;
}

export function Contratacao14133DetalheSheet({
  contratacao,
  onOpenChange,
  onInspectFornecedor,
}: Contratacao14133DetalheSheetProps) {
  const itensQuery = useQuery({
    queryKey: ['contratacao-14133-itens', contratacao?.key],
    queryFn: () => contratacoes14133Service.getItensCompra(contratacao!),
    enabled: Boolean(contratacao),
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const resultadosPorItem = useMemo(() => {
    const map = new Map<number, ResultadoContratacao14133[]>();
    for (const res of itensQuery.data?.resultados ?? []) {
      if (res.numeroItem === null) continue;
      const list = map.get(res.numeroItem) ?? [];
      list.push(res);
      map.set(res.numeroItem, list);
    }
    return map;
  }, [itensQuery.data?.resultados]);

  if (!contratacao) return null;

  const pncpUrl =
    contratacao.orgaoCnpj && contratacao.anoCompra && contratacao.sequencialCompra
      ? buildPncpCompraUrl(contratacao.orgaoCnpj, contratacao.anoCompra, contratacao.sequencialCompra)
      : null;

  const economia =
    contratacao.valorTotalEstimado && contratacao.valorTotalHomologado && contratacao.valorTotalEstimado > 0
      ? Math.round(((contratacao.valorTotalEstimado - contratacao.valorTotalHomologado) / contratacao.valorTotalEstimado) * 1000) / 10
      : null;

  const enqLabel = enquadramentoLabel(contratacao.enquadramentoArt75);

  return (
    <Sheet open={Boolean(contratacao)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>
                {contratacao.modalidadeNome} {contratacao.numeroCompra ?? contratacao.sequencialCompra ?? '-'}/{contratacao.anoCompra ?? '-'}
              </SheetTitle>
              {enqLabel ? (
                <Badge variant="outline" className="border-brand-500/35 bg-brand-50 text-[11px] font-semibold text-brand-700">
                  {enqLabel}
                </Badge>
              ) : null}
              {contratacao.srp ? (
                <Badge variant="secondary" className="text-[11px]">SRP</Badge>
              ) : null}
            </div>
            {pncpUrl ? (
              <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                <a href={pncpUrl} target="_blank" rel="noreferrer">
                  Abrir no PNCP <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            ) : null}
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5" />
              {contratacao.uasgCodigo ?? '-'} {contratacao.uasgNome ? `- ${contratacao.uasgNome}` : ''}
            </span>
            {contratacao.processo ? <span>· Processo {contratacao.processo}</span> : null}
            {contratacao.situacaoCompraNome ? <span>· {contratacao.situacaoCompraNome}</span> : null}
          </SheetDescription>
        </SheetHeader>

        <Tabs defaultValue="resumo" className="flex flex-1 flex-col overflow-hidden">
          <div className="border-b border-border bg-muted/20 px-6 py-2.5">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="resumo" className="gap-1.5 text-xs">
                <FileText className="h-3.5 w-3.5" /> Resumo & Amparo Legal
              </TabsTrigger>
              <TabsTrigger value="itens" className="gap-1.5 text-xs">
                <Package className="h-3.5 w-3.5" /> Itens & Resultados
                {itensQuery.data ? ` (${itensQuery.data.itens.length})` : ''}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="resumo" className="mt-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="rounded-lg border border-border bg-muted/25 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Objeto da contratação
              </div>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-text-primary">
                {contratacao.objetoCompra ?? 'Objeto não informado.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Valor estimado</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-text-primary">
                  {contratacao.valorTotalEstimado !== null ? formatMoeda(contratacao.valorTotalEstimado) : '-'}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Valor homologado</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700">
                  {contratacao.valorTotalHomologado !== null ? formatMoeda(contratacao.valorTotalHomologado) : 'Aguardando'}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Economia</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-primary">
                  {economia !== null ? `${economia.toFixed(1)}%` : '-'}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Scale className="h-3.5 w-3.5" /> Fundamentação / Amparo Legal
              </div>
              <div className="mt-1.5 text-sm font-semibold text-text-primary">
                {contratacao.amparoLegalNome ?? 'Não informado'}
                {contratacao.amparoLegalCodigo !== null ? (
                  <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                    (cód. PNCP {contratacao.amparoLegalCodigo})
                  </span>
                ) : null}
              </div>
              {contratacao.amparoLegalDescricao ? (
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {contratacao.amparoLegalDescricao}
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="space-y-1.5 rounded-lg border border-border bg-card p-3.5">
                <div className="font-semibold text-text-primary">Identificação PNCP / Compras.gov.br</div>
                <div className="text-muted-foreground">
                  Controle PNCP: <span className="font-mono text-text-primary">{contratacao.numeroControlePncp ?? '-'}</span>
                </div>
                <div className="text-muted-foreground">
                  ID Compra: <span className="font-mono text-text-primary">{contratacao.idCompra ?? '-'}</span>
                </div>
                <div className="text-muted-foreground">
                  Modo de disputa: <span className="text-text-primary">{contratacao.modoDisputaNome ?? '-'}</span>
                </div>
              </div>
              <div className="space-y-1.5 rounded-lg border border-border bg-card p-3.5">
                <div className="font-semibold text-text-primary">Datas</div>
                <div className="text-muted-foreground">
                  Publicação PNCP: <span className="font-mono text-text-primary">{formatDataCurta(contratacao.dataPublicacaoPncp)}</span>
                </div>
                <div className="text-muted-foreground">
                  Abertura de propostas: <span className="font-mono text-text-primary">{formatDataCurta(contratacao.dataAberturaProposta)}</span>
                </div>
                <div className="text-muted-foreground">
                  Encerramento: <span className="font-mono text-text-primary">{formatDataCurta(contratacao.dataEncerramentoProposta)}</span>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="itens" className="mt-0 flex-1 overflow-y-auto px-6 py-5">
            {itensQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando itens e resultados homologados...
              </div>
            ) : itensQuery.error ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive">
                Não foi possível carregar os itens: {itensQuery.error instanceof Error ? itensQuery.error.message : 'erro desconhecido'}
              </div>
            ) : (itensQuery.data?.itens.length ?? 0) === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Nenhum item detalhado retornado para esta contratação no PNCP/Compras.gov.br.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>Item / PDM / Classe</TableHead>
                      <TableHead className="text-right">Qtd.</TableHead>
                      <TableHead className="text-right">Estimado</TableHead>
                      <TableHead>Fornecedor vencedor / Homologado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(itensQuery.data?.itens ?? []).map((item) => {
                      const resList = item.numeroItem !== null ? (resultadosPorItem.get(item.numeroItem) ?? []) : [];
                      const vencedor = resList[0];
                      return (
                        <TableRow key={item.key}>
                          <TableCell className="align-top font-mono text-xs">{item.numeroItem ?? '-'}</TableCell>
                          <TableCell className="max-w-[300px] align-top text-xs">
                            <div className="font-medium text-text-primary">{item.descricaoResumida ?? '-'}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              {item.codItemCatalogo ? (
                                <span className="font-mono">CAT {item.codItemCatalogo}</span>
                              ) : null}
                              {item.nomePdm ? (
                                <Badge variant="outline" className="text-[10px]">PDM {item.codigoPdm ?? ''} · {item.nomePdm}</Badge>
                              ) : item.nomeClasse ? (
                                <Badge variant="outline" className="text-[10px]">Classe {item.codigoClasse ?? ''} · {item.nomeClasse}</Badge>
                              ) : null}
                              {item.situacaoItemNome ? (
                                <Badge variant="secondary" className="text-[10px]">{item.situacaoItemNome}</Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                            {formatQuantidade(item.quantidade)} {item.unidadeMedida ?? ''}
                          </TableCell>
                          <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                            {item.valorTotalEstimado !== null ? formatMoeda(item.valorTotalEstimado) : '-'}
                          </TableCell>
                          <TableCell className="align-top text-xs">
                            {vencedor ? (
                              <div className="space-y-1">
                                <div className="font-semibold text-text-primary">{vencedor.nomeFornecedor ?? '-'}</div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <span className="font-mono">{formatCnpjCpf(vencedor.niFornecedor)}</span>
                                  {vencedor.valorTotalHomologado !== null ? (
                                    <span className="font-mono font-semibold text-emerald-700">
                                      {formatMoeda(vencedor.valorTotalHomologado)}
                                    </span>
                                  ) : null}
                                  {vencedor.aplicacaoBeneficioMeepp ? (
                                    <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700">
                                      ME/EPP
                                    </Badge>
                                  ) : null}
                                </div>
                                {vencedor.niFornecedor && onInspectFornecedor ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 gap-1 px-1.5 text-[11px] text-primary"
                                    onClick={() => {
                                      onInspectFornecedor(vencedor.niFornecedor!);
                                      onOpenChange(false);
                                    }}
                                  >
                                    <UserSearch className="h-3 w-3" /> Ver dossiê do fornecedor
                                  </Button>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">Sem resultado homologado</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
