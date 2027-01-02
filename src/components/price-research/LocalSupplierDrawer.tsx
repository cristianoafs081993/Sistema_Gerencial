import { useEffect, useState } from 'react';
import { Building2, Mail, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { PriceResearchCandidate } from '@/lib/priceResearch';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemDescription: string;
  defaultUnit: string;
  onAddCandidate: (candidate: PriceResearchCandidate) => void;
  onOpenEmailDialog: () => void;
};

export function LocalSupplierDrawer({
  open,
  onOpenChange,
  itemDescription,
  defaultUnit,
  onAddCandidate,
  onOpenEmailDialog,
}: Props) {
  const [supplierName, setSupplierName] = useState('');
  const [supplierDoc, setSupplierDoc] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [freight, setFreight] = useState('');
  const [unit, setUnit] = useState(defaultUnit || 'UN');
  const [quoteDate, setQuoteDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (open) {
      setUnit(defaultUnit || 'UN');
    }
  }, [open, defaultUnit]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsedPrice = Number(unitPrice.replace(',', '.'));
    const parsedFreight = Number(freight.replace(',', '.')) || 0;

    if (!supplierName.trim()) {
      toast.error('Informe a razão social ou nome do fornecedor.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      toast.error('Informe um preço unitário válido.');
      return;
    }

    onAddCandidate({
      id: `local-${crypto.randomUUID()}`,
      sourceType: 'custom',
      sourceLabel: 'Fornecedor Local',
      sourceUrl: '',
      purchaseId: 'COTACAO-DIRETA',
      purchaseItemId: 'PROPOSTA',
      purchaseDate: quoteDate,
      resultDate: quoteDate,
      supplierDocument: supplierDoc.trim() || null,
      supplierName: supplierName.trim(),
      agencyCode: 'FORNECEDOR',
      agencyName: supplierName.trim(),
      state: 'RN',
      municipality: null,
      description: itemDescription || 'Cotação direta com fornecedor',
      detailedDescription: null,
      brand: null,
      quantity: 1,
      originalUnitPrice: parsedPrice,
      comparableUnitPrice: parsedPrice + parsedFreight,
      freightCost: parsedFreight > 0 ? parsedFreight : undefined,
      originalUnitLabel: unit.trim().toUpperCase() || 'UN',
      unitCompatible: true,
      aiScore: 100,
      aiReason: 'Pesquisa direta com fornecedor (IN 65/2021, art. 5º, IV)',
      selected: true,
      exclusionReason: '',
      rawData: { manualLocalSupplier: true },
    });

    setSupplierName('');
    setSupplierDoc('');
    setUnitPrice('');
    setFreight('');
    toast.success('Cotação do fornecedor incluída na cesta.');
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" />
            Cotação Direta com Fornecedor (Inciso IV)
          </SheetTitle>
          <SheetDescription className="text-xs">
            Registre uma proposta recebida ou dispare pedidos de cotação por e-mail pelo SIAGES.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-accent/50 p-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-foreground">Precisa pedir orçamento?</p>
              <p className="text-[11px] text-muted-foreground">
                Envie e-mail formal com a lista de itens e rastreio de envio.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 gap-1.5 text-xs"
              onClick={() => {
                onOpenChange(false);
                onOpenEmailDialog();
              }}
            >
              <Mail className="h-3.5 w-3.5" /> Enviar e-mail
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="local-drawer-name" className="text-xs">
                Razão social / Nome fantasia *
              </Label>
              <Input
                id="local-drawer-name"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Ex.: Comercial Potiguar Ltda"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="local-drawer-doc" className="text-xs">
                  CNPJ / CPF *
                </Label>
                <Input
                  id="local-drawer-doc"
                  value={supplierDoc}
                  onChange={(e) => setSupplierDoc(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="local-drawer-date" className="text-xs">
                  Data da proposta *
                </Label>
                <Input
                  id="local-drawer-date"
                  type="date"
                  value={quoteDate}
                  onChange={(e) => setQuoteDate(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="local-drawer-price" className="text-xs">
                  Preço unitário (R$) *
                </Label>
                <Input
                  id="local-drawer-price"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="0,00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="local-drawer-freight" className="text-xs">
                  Frete (R$)
                </Label>
                <Input
                  id="local-drawer-freight"
                  value={freight}
                  onChange={(e) => setFreight(e.target.value)}
                  placeholder="0,00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="local-drawer-unit" className="text-xs">
                  Unidade
                </Label>
                <Input
                  id="local-drawer-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value.toUpperCase())}
                  placeholder="UN"
                  className="h-9 font-mono text-xs uppercase"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" className="gap-1.5">
                <Plus className="h-4 w-4" /> Adicionar à cesta
              </Button>
            </div>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
}
