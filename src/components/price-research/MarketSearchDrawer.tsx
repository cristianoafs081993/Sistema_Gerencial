import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Plus,
  Puzzle,
  Search,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { PriceResearchCandidate, PriceResearchCandidateSourceType } from '@/lib/priceResearch';
import {
  marketSearchService,
  type ExtensionBridgeStatus,
  type MarketSearchProviderId,
  type MarketSearchResult,
} from '@/services/marketSearch';

const MARKET_PROVIDERS: Array<{ id: MarketSearchProviderId; label: string }> = [
  { id: 'amazon', label: 'Amazon' },
  { id: 'mercadolivre', label: 'Mercado Livre' },
  { id: 'kalunga', label: 'Kalunga' },
  { id: 'magalu', label: 'Magalu' },
  { id: 'kabum', label: 'KaBuM!' },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultQuery: string;
  existingUrls: Set<string>;
  extensionStatus: ExtensionBridgeStatus;
  onAddCandidate: (candidate: PriceResearchCandidate) => void;
  onUpdateCandidate: (candidateId: string, patch: Partial<PriceResearchCandidate>) => void;
};

function parsePriceValue(raw: string): number {
  if (!raw) return 0;
  let clean = raw.replace(/[R$\s]/gi, '').trim();
  if (clean.includes(',') && clean.includes('.')) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.');
  }
  const num = parseFloat(clean);
  return Number.isFinite(num) ? num : 0;
}

function inferProviderFromUrl(url: string): { sourceType: PriceResearchCandidateSourceType; label: string; host: string } {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (host.includes('amazon')) return { sourceType: 'amazon', label: 'Amazon', host };
    if (host.includes('mercadolivre')) return { sourceType: 'mercadolivre', label: 'Mercado Livre', host };
    if (host.includes('magazineluiza') || host.includes('magalu')) return { sourceType: 'magalu', label: 'Magalu', host };
    if (host.includes('kalunga')) return { sourceType: 'kalunga', label: 'Kalunga', host };
    if (host.includes('kabum')) return { sourceType: 'kabum', label: 'KaBuM!', host };
    if (host.includes('americanas')) return { sourceType: 'americanas', label: 'Americanas', host };
    if (host.includes('casasbahia')) return { sourceType: 'casasbahia', label: 'Casas Bahia', host };
    if (host.includes('dell')) return { sourceType: 'dell', label: 'Dell', host };
    if (host.includes('lenovo')) return { sourceType: 'lenovo', label: 'Lenovo', host };
    return { sourceType: 'web', label: host, host };
  } catch {
    return { sourceType: 'web', label: 'Internet', host: 'internet' };
  }
}

export function MarketSearchDrawer({
  open,
  onOpenChange,
  defaultQuery,
  existingUrls,
  extensionStatus,
  onAddCandidate,
  onUpdateCandidate,
}: Props) {
  const [activeMode, setActiveMode] = useState<'search' | 'manual'>('search');
  const [query, setQuery] = useState(defaultQuery);
  const [selectedProviders, setSelectedProviders] = useState<MarketSearchProviderId[]>(['amazon', 'mercadolivre', 'kalunga']);
  const [cep, setCep] = useState<string>(() => (typeof localStorage !== 'undefined' ? localStorage.getItem('pp_freight_cep') || '' : ''));
  const [results, setResults] = useState<MarketSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [capturingLinks, setCapturingLinks] = useState<Set<string>>(new Set());

  // Cadastro rápido por link + print (Ctrl+V ou captura pela extensão)
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualFreight, setManualFreight] = useState('');
  const [manualEvidenceUrl, setManualEvidenceUrl] = useState('');
  const [isUploadingManualEvidence, setIsUploadingManualEvidence] = useState(false);
  const [isCapturingManualUrl, setIsCapturingManualUrl] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && defaultQuery && !query) {
      setQuery(defaultQuery);
    }
  }, [open, defaultQuery, query]);

  const handleSearch = async () => {
    if (!query.trim()) {
      toast.error('Digite o produto que deseja pesquisar nas lojas.');
      return;
    }
    if (selectedProviders.length === 0) {
      toast.error('Selecione pelo menos uma loja.');
      return;
    }
    setIsSearching(true);
    try {
      const response = await marketSearchService.search(query.trim(), selectedProviders);
      setResults(response.results);
      if (response.results.length === 0) {
        toast.info('Nenhuma oferta retornada automaticamente. Você também pode colar o link na aba "Link + Print".');
      } else {
        toast.success(`${response.results.length} oferta(s) encontrada(s).`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível pesquisar nas lojas.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddResult = async (result: MarketSearchResult) => {
    if (existingUrls.has(result.link)) {
      toast.info('Esta oferta já está na cesta.');
      return;
    }
    const price = result.numericPrice ?? parsePriceValue(result.price);
    if (price <= 0) {
      toast.error('Preço inválido para esta oferta.');
      return;
    }
    const providerInfo = inferProviderFromUrl(result.link);
    const candidateId = `market-${providerInfo.sourceType}-${crypto.randomUUID()}`;
    const todayIso = new Date().toISOString().slice(0, 10);

    onAddCandidate({
      id: candidateId,
      sourceType: providerInfo.sourceType,
      sourceLabel: providerInfo.label,
      sourceUrl: result.link,
      thumbnailLink: result.thumbnailLink,
      displayLink: result.displayLink || providerInfo.host,
      purchaseId: 'E-COMMERCE',
      purchaseItemId: 'OFERTA',
      purchaseDate: todayIso,
      resultDate: todayIso,
      evidenceCapturedAt: new Date().toISOString(),
      supplierDocument: null,
      supplierName: providerInfo.label,
      agencyCode: 'INTERNET',
      agencyName: result.displayLink || providerInfo.host,
      state: null,
      municipality: null,
      description: result.title,
      detailedDescription: result.snippet || null,
      brand: null,
      quantity: 1,
      originalUnitPrice: price,
      comparableUnitPrice: price,
      originalUnitLabel: 'UN',
      unitCompatible: true,
      aiScore: 100,
      aiReason: 'Pesquisa em sítio eletrônico especializado (IN 65/2021, art. 5º, III)',
      selected: true,
      exclusionReason: '',
      rawData: { ...result },
    });

    toast.success('Oferta incluída na cesta. Capturando print de evidência...');
    setCapturingLinks((prev) => new Set(prev).add(result.link));
    try {
      const captured = await marketSearchService.capture(result.link, cep || undefined);
      const freightCost = captured.freight.status !== 'pending' && captured.freight.total != null
        ? captured.freight.total
        : undefined;
      onUpdateCandidate(candidateId, {
        evidenceImage: captured.imageUrl,
        evidenceCapturedAt: captured.capturedAt || new Date().toISOString(),
        freightCost,
        comparableUnitPrice: price + (freightCost ?? 0),
      });
      toast.success(
        captured.freight.status === 'free'
          ? 'Print salvo na evidência (frete grátis detectado).'
          : captured.freight.status === 'captured' && freightCost != null
            ? `Print salvo na evidência (frete R$ ${freightCost.toFixed(2).replace('.', ',')}).`
            : 'Print da oferta salvo na evidência.',
      );
    } catch {
      toast.info('Oferta adicionada, mas o print automático não pôde ser obtido. Você pode colar um print (Ctrl+V) manualmente.');
    } finally {
      setCapturingLinks((prev) => {
        const next = new Set(prev);
        next.delete(result.link);
        return next;
      });
    }
  };

  const handleUploadManualBlob = async (blob: File | Blob) => {
    setIsUploadingManualEvidence(true);
    try {
      const imageUrl = await marketSearchService.uploadEvidenceFile(blob);
      setManualEvidenceUrl(imageUrl);
      toast.success('Print anexado à cotação.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao enviar o print.');
    } finally {
      setIsUploadingManualEvidence(false);
    }
  };

  const handleCaptureManualUrl = async () => {
    if (!manualUrl.trim()) {
      toast.error('Cole o link do produto antes de capturar.');
      return;
    }
    setIsCapturingManualUrl(true);
    try {
      const captured = await marketSearchService.capture(manualUrl.trim(), cep || undefined);
      setManualEvidenceUrl(captured.imageUrl);
      if (captured.title && !manualTitle.trim()) setManualTitle(captured.title);
      if (captured.price && captured.price > 0 && !manualPrice.trim()) {
        setManualPrice(String(captured.price).replace('.', ','));
      }
      if (captured.freight.status === 'captured' && captured.freight.total != null && !manualFreight.trim()) {
        setManualFreight(String(captured.freight.total).replace('.', ','));
      }
      toast.success('Print e dados capturados automaticamente pela Extensão SIAGES.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao capturar pela extensão.');
    } finally {
      setIsCapturingManualUrl(false);
    }
  };

  const handleSaveManualQuote = () => {
    const cleanUrl = manualUrl.trim();
    const unitPrice = parsePriceValue(manualPrice);
    const freight = parsePriceValue(manualFreight);
    if (!cleanUrl || unitPrice <= 0) {
      toast.error('Informe a URL da oferta e um preço unitário válido.');
      return;
    }
    const providerInfo = inferProviderFromUrl(cleanUrl);
    const todayIso = new Date().toISOString().slice(0, 10);
    onAddCandidate({
      id: `market-${providerInfo.sourceType}-${crypto.randomUUID()}`,
      sourceType: providerInfo.sourceType,
      sourceLabel: providerInfo.label,
      sourceUrl: cleanUrl,
      displayLink: providerInfo.host,
      evidenceImage: manualEvidenceUrl || undefined,
      evidenceCapturedAt: new Date().toISOString(),
      freightCost: freight > 0 ? freight : undefined,
      purchaseId: 'E-COMMERCE',
      purchaseItemId: 'MANUAL',
      purchaseDate: todayIso,
      resultDate: todayIso,
      supplierDocument: null,
      supplierName: providerInfo.label,
      agencyCode: 'INTERNET',
      agencyName: providerInfo.host,
      state: null,
      municipality: null,
      description: manualTitle.trim() || defaultQuery || `Cotação ${providerInfo.label}`,
      detailedDescription: null,
      brand: null,
      quantity: 1,
      originalUnitPrice: unitPrice,
      comparableUnitPrice: unitPrice + (freight > 0 ? freight : 0),
      originalUnitLabel: 'UN',
      unitCompatible: true,
      aiScore: 100,
      aiReason: 'Cotação em sítio eletrônico especializado (IN 65/2021, art. 5º, III)',
      selected: true,
      exclusionReason: '',
      rawData: { url: cleanUrl, manual: true },
    });
    setManualUrl('');
    setManualTitle('');
    setManualPrice('');
    setManualFreight('');
    setManualEvidenceUrl('');
    toast.success('Cotação de internet incluída na cesta.');
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Globe className="h-4 w-4 text-primary" />
              Pesquisa em Lojas / Internet (Inciso III)
            </SheetTitle>
            <Badge
              variant="outline"
              className={
                extensionStatus.available
                  ? 'border-success/35 bg-success/10 text-success text-[11px]'
                  : 'border-border bg-muted text-muted-foreground text-[11px]'
              }
            >
              <Puzzle className="mr-1 h-3 w-3" />
              {extensionStatus.available
                ? `Extensão SIAGES ${extensionStatus.version ? `v${extensionStatus.version}` : 'ativa'}`
                : 'Sem extensão · Modo manual'}
            </Badge>
          </div>
          <SheetDescription className="text-xs">
            Pesquise em lojas pela Extensão SIAGES com print automático ou cole qualquer link com print (Ctrl+V).
          </SheetDescription>
        </SheetHeader>

        {/* Seletor de modo (sublinhado Gov.br DS) */}
        <div className="flex border-b border-border px-6">
          <button
            type="button"
            onClick={() => setActiveMode('search')}
            className={`border-b-[3px] px-3 py-2.5 text-xs font-bold transition-colors ${
              activeMode === 'search'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Buscar em lojas (Extensão)
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('manual')}
            className={`border-b-[3px] px-3 py-2.5 text-xs font-bold transition-colors ${
              activeMode === 'manual'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Link direto + Print (Ctrl+V)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* CEP compartilhado */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="h-3.5 w-3.5 text-primary" />
              <span>CEP do campus para referência de frete:</span>
            </div>
            <Input
              value={cep}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, '').slice(0, 8);
                const formatted = raw.length > 5 ? `${raw.slice(0, 5)}-${raw.slice(5)}` : raw;
                setCep(formatted);
                if (typeof localStorage !== 'undefined') localStorage.setItem('pp_freight_cep', raw);
              }}
              placeholder="59380-000"
              className="h-7 w-28 font-mono text-xs"
            />
          </div>

          {activeMode === 'search' ? (
            <div className="space-y-4">
              {!extensionStatus.available && (
                <div className="rounded-lg border border-warning/35 bg-warning/10 p-3 text-xs text-warning space-y-1">
                  <p className="font-bold">Extensão SIAGES não detectada nesta aba.</p>
                  <p>
                    Instale ou atualize a Extensão SIAGES para pesquisar direto em Amazon, Mercado Livre, Kalunga, Magalu e KaBuM! com captura automática de tela — ou use a aba <strong>Link direto + Print</strong>.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                {MARKET_PROVIDERS.map((prov) => {
                  const checked = selectedProviders.includes(prov.id);
                  return (
                    <label key={prov.id} className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(val) => {
                          setSelectedProviders((prev) =>
                            val ? [...prev, prov.id] : prev.filter((item) => item !== prov.id),
                          );
                        }}
                      />
                      {prov.label}
                    </label>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSearch();
                  }}
                  placeholder="Ex.: cadeira giratória escritório NR-17..."
                  className="h-9 text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-9 gap-1.5 px-4"
                  onClick={() => void handleSearch()}
                  disabled={isSearching}
                >
                  {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Buscar
                </Button>
              </div>

              {extensionStatus.available && (
                <p className="text-[11px] text-muted-foreground">
                  Dica: você também pode abrir qualquer loja em outra aba e pressionar <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]">Alt+P</kbd> para capturar preço + print direto para esta cesta.
                </p>
              )}

              {results.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border py-10 text-center space-y-1.5">
                  <ShoppingBag className="mx-auto h-6 w-6 text-muted-foreground/60" />
                  <p className="text-xs font-semibold text-foreground">Nenhuma oferta listada</p>
                  <p className="text-[11px] text-muted-foreground">
                    Busque acima para trazer preços das lojas sem sair da pesquisa.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {results.map((result, idx) => {
                    const isAdded = existingUrls.has(result.link);
                    const isCapturing = capturingLinks.has(result.link);
                    return (
                      <div
                        key={`${result.link}-${idx}`}
                        className="flex flex-col justify-between rounded-lg border border-border bg-card p-3 space-y-2.5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {result.provider}
                            </Badge>
                            <a
                              href={result.link}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-primary hover:underline inline-flex items-center gap-0.5"
                            >
                              Abrir <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </div>
                          {result.thumbnailLink && (
                            <div className="flex h-24 items-center justify-center rounded border border-border/50 bg-white p-1.5">
                              <img
                                src={result.thumbnailLink}
                                alt={result.title}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                          )}
                          <p className="line-clamp-2 text-xs font-semibold text-foreground leading-snug">
                            {result.title}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {result.price}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant={isAdded ? 'outline' : 'default'}
                            className="h-7 gap-1 px-2.5 text-xs"
                            disabled={isAdded || isCapturing}
                            onClick={() => void handleAddResult(result)}
                          >
                            {isCapturing ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" /> Capturando...
                              </>
                            ) : isAdded ? (
                              <>
                                <Check className="h-3 w-3" /> Na cesta
                              </>
                            ) : (
                              <>
                                <Plus className="h-3 w-3" /> Usar + Print
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div
              className="space-y-3"
              onPaste={(event) => {
                const items = event.clipboardData?.items;
                if (!items) return;
                for (let i = 0; i < items.length; i += 1) {
                  if (items[i].type.startsWith('image/')) {
                    const file = items[i].getAsFile();
                    if (file) {
                      event.preventDefault();
                      void handleUploadManualBlob(file);
                      return;
                    }
                  }
                }
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="manual-market-url" className="text-xs">
                  Link da oferta (URL) *
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="manual-market-url"
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    placeholder="https://www.amazon.com.br/..."
                    className="h-9 text-xs"
                  />
                  {extensionStatus.available && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 shrink-0 gap-1.5 text-xs"
                      disabled={isCapturingManualUrl || !manualUrl.trim()}
                      onClick={() => void handleCaptureManualUrl()}
                    >
                      {isCapturingManualUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                      Capturar print
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-market-title" className="text-xs">
                  Descrição do produto na loja
                </Label>
                <Input
                  id="manual-market-title"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder={defaultQuery || 'Descrição do produto'}
                  className="h-9 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-market-price" className="text-xs">
                    Preço unitário (R$) *
                  </Label>
                  <Input
                    id="manual-market-price"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    placeholder="0,00"
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-market-freight" className="text-xs">
                    Frete (R$) — opcional
                  </Label>
                  <Input
                    id="manual-market-freight"
                    value={manualFreight}
                    onChange={(e) => setManualFreight(e.target.value)}
                    placeholder="0,00"
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Área de colar print (Ctrl+V) ou upload */}
              <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center space-y-2">
                {manualEvidenceUrl ? (
                  <div className="space-y-2">
                    <img
                      src={manualEvidenceUrl}
                      alt="Print da evidência"
                      className="mx-auto max-h-48 rounded border border-border object-contain bg-white"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-destructive"
                      onClick={() => setManualEvidenceUrl('')}
                    >
                      Remover print
                    </Button>
                  </div>
                ) : (
                  <>
                    <ClipboardPaste className="mx-auto h-5 w-5 text-muted-foreground" />
                    <p className="text-xs font-semibold text-foreground">
                      Cole o print com Ctrl+V aqui ou selecione uma imagem
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadManualBlob(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1.5 text-xs"
                      disabled={isUploadingManualEvidence}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isUploadingManualEvidence ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      Enviar imagem
                    </Button>
                  </>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <Button type="button" size="sm" className="gap-1.5" onClick={handleSaveManualQuote}>
                  <Plus className="h-4 w-4" /> Adicionar à cesta
                </Button>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
