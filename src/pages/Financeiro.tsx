import { useEffect, useMemo, useState } from 'react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { TableSkeletonRows } from '@/components/design-system/TableSkeletonRows';
import {
  FinanceiroDisponivelCard,
  loadLatestFinanceiroCardsFromDb,
} from '@/services/financeiroImportService';

export default function Financeiro() {
  const [cards, setCards] = useState<FinanceiroDisponivelCard[]>([]);
  const [fileName, setFileName] = useState('');
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  const cardsComSaldo = useMemo(
    () => cards.filter((card) => (card.saldoDisponivel || 0) > 0),
    [cards],
  );

  const formatCurrency = (value: number | null) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

  const loadLatest = async () => {
    try {
      setIsLoadingInitial(true);
      const latest = await loadLatestFinanceiroCardsFromDb();
      setCards(latest.cards);
      setFileName(latest.sourceFile);
    } catch (error) {
      console.error('Erro ao carregar financeiro do banco:', error);
    } finally {
      setIsLoadingInitial(false);
    }
  };

  useEffect(() => {
    loadLatest();
  }, []);

  return (
    <div className="space-y-6 pb-10">
      <DataTablePanel
        mobile={
          <MobileCardList
            isLoading={isLoadingInitial}
            isEmpty={cardsComSaldo.length === 0}
            empty="Nenhum registro com saldo disponivel."
          >
            {cardsComSaldo.map((card) => (
              <MobileDataCard
                key={`${card.fonteCodigo}-${card.vinculacaoCodigo}`}
                title={
                  <>
                    <span className="font-normal text-muted-foreground">Fonte </span>
                    <span className="font-mono">{card.fonteCodigo}</span>
                  </>
                }
                subtitle={card.fonteDescricao || undefined}
                valueLabel="Disponível"
                value={formatCurrency(card.saldoDisponivel)}
                valueClassName="text-action-primary"
                fields={[
                  {
                    label: 'Vinculação',
                    value: [card.vinculacaoCodigo, card.vinculacaoDescricao].filter(Boolean).join(' · '),
                    full: true,
                  },
                ]}
              />
            ))}
          </MobileCardList>
        }
      >
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow className="hover:bg-transparent border-b border-border-default/50">
              <TableHead className="px-6 py-3 text-xs font-semibold uppercase tracking-wider">Fonte</TableHead>
              <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">Descricao da Fonte</TableHead>
              <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">Vinculacao</TableHead>
              <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">Descricao da Vinculacao</TableHead>
              <TableHead className="px-6 py-3 text-right text-xs font-semibold uppercase tracking-wider">Disponivel</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingInitial ? (
              <TableSkeletonRows
                rows={8}
                columns={5}
                widths={['w-20', 'w-56', 'w-20', 'w-64', 'w-24 ml-auto']}
              />
            ) : cardsComSaldo.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground italic">
                  Nenhum registro com saldo disponivel.
                </TableCell>
              </TableRow>
            ) : (
              cardsComSaldo.map((card) => (
                <TableRow key={`${card.fonteCodigo}-${card.vinculacaoCodigo}`} className="border-b border-border-default/30 last:border-0">
                  <TableCell className="px-6 py-3 font-mono text-xs font-semibold">{card.fonteCodigo}</TableCell>
                  <TableCell className="px-4 py-3 text-xs text-muted-foreground">{card.fonteDescricao || '-'}</TableCell>
                  <TableCell className="px-4 py-3 font-mono text-xs font-semibold">{card.vinculacaoCodigo}</TableCell>
                  <TableCell className="px-4 py-3 text-xs text-muted-foreground">{card.vinculacaoDescricao || '-'}</TableCell>
                  <TableCell className="px-6 py-3 text-right font-bold text-sm text-action-primary">
                    {formatCurrency(card.saldoDisponivel)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DataTablePanel>
    </div>
  );
}
