import { supabase } from '@/lib/supabase';

export type MarketSearchProviderId = 'amazon' | 'mercadolivre' | 'kalunga' | 'magalu' | 'kabum';

export type MarketSearchResult = {
  provider: MarketSearchProviderId | string;
  title: string;
  link: string;
  displayLink: string;
  snippet: string;
  price: string;
  numericPrice?: number | null;
  thumbnailLink?: string;
};

export type FreightResult = {
  status: 'free' | 'captured' | 'pending';
  total: number | null;
  cep: string;
  text: string;
};

export type CaptureResult = {
  imageUrl: string;
  freight: FreightResult;
  title?: string;
  price?: number | null;
  url?: string;
  provider?: string;
  capturedAt?: string;
};

export type ExtensionBridgeStatus = {
  available: boolean;
  version?: string;
  capabilities: string[];
};

export type ExtensionCapturedQuotePayload = {
  title: string;
  price: number | null;
  priceText?: string;
  url: string;
  displayLink: string;
  provider: string;
  dataUrl: string;
  capturedAt: string;
  freight?: FreightResult;
};

const SCRAPER_URL = import.meta.env.VITE_MARKET_SEARCH_URL || '';
const SCRAPER_TOKEN = import.meta.env.VITE_MARKET_SEARCH_TOKEN || '';

const BRIDGE_SOURCE_PAGE = 'siages-price-research-page';
const BRIDGE_SOURCE_EXT = 'siages-price-research-extension';

function dataUrlToPngBlob(dataUrl: string): Blob {
  const base64Content = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const binaryString = atob(base64Content);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  return new Blob([bytes], { type: mimeMatch?.[1] || 'image/png' });
}

function sendExtensionBridgeRequest<T>(
  type: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 25000,
): Promise<T> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Extensão SIAGES indisponível fora do navegador.'));
  }

  return new Promise<T>((resolve, reject) => {
    const requestId = `pr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('Tempo esgotado ao comunicar com a Extensão SIAGES.'));
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const msg = event.data as {
        source?: string;
        requestId?: string;
        ok?: boolean;
        error?: string;
        data?: T;
      } | null;
      if (!msg || msg.source !== BRIDGE_SOURCE_EXT || msg.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (!msg.ok) {
        reject(new Error(msg.error || 'Falha na comunicação com a Extensão SIAGES.'));
        return;
      }
      resolve(msg.data as T);
    };

    window.addEventListener('message', onMessage);
    window.postMessage(
      {
        source: BRIDGE_SOURCE_PAGE,
        requestId,
        type,
        payload,
      },
      window.location.origin,
    );
  });
}

export async function uploadPriceEvidenceBlob(blob: Blob, extension = 'png'): Promise<string> {
  const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
  const fileName = `evidencias/${crypto.randomUUID()}.${safeExt}`;
  const { error: uploadError } = await supabase.storage
    .from('price-research-evidence')
    .upload(fileName, blob, {
      contentType: blob.type || `image/${safeExt}`,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Erro ao salvar o print da evidência: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabase.storage
    .from('price-research-evidence')
    .getPublicUrl(fileName);

  if (!publicUrlData?.publicUrl) {
    throw new Error('Não foi possível obter a URL pública da evidência.');
  }

  return publicUrlData.publicUrl;
}

export const marketSearchService = {
  async detectExtension(timeoutMs = 700): Promise<ExtensionBridgeStatus> {
    if (typeof window === 'undefined') {
      return { available: false, capabilities: [] };
    }
    try {
      const data = await sendExtensionBridgeRequest<{ version?: string; capabilities?: string[] }>(
        'ping',
        {},
        timeoutMs,
      );
      return {
        available: true,
        version: data?.version,
        capabilities: Array.isArray(data?.capabilities) ? data.capabilities : ['search', 'capture'],
      };
    } catch {
      return { available: false, capabilities: [] };
    }
  },

  subscribeCapturedQuotes(
    onCapture: (payload: ExtensionCapturedQuotePayload) => void,
  ): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = (event: MessageEvent) => {
      if (event.source !== window) return;
      const msg = event.data as {
        source?: string;
        type?: string;
        payload?: ExtensionCapturedQuotePayload;
      } | null;
      if (msg?.source === BRIDGE_SOURCE_EXT && msg.type === 'captured-quote' && msg.payload) {
        onCapture(msg.payload);
      }
    };
    window.addEventListener('message', handler);
    // Pede à extensão eventual captura pendente feita antes de voltar para a aba do SIAGES.
    window.postMessage(
      { source: BRIDGE_SOURCE_PAGE, type: 'pull-pending-captures' },
      window.location.origin,
    );
    return () => window.removeEventListener('message', handler);
  },

  async uploadEvidenceDataUrl(dataUrl: string): Promise<string> {
    const blob = dataUrlToPngBlob(dataUrl);
    const ext = blob.type.includes('jpeg') || blob.type.includes('jpg') ? 'jpg' : 'png';
    return uploadPriceEvidenceBlob(blob, ext);
  },

  async uploadEvidenceFile(file: File | Blob): Promise<string> {
    const ext = file instanceof File
      ? (file.name.split('.').pop()?.toLowerCase() || 'png')
      : (file.type.includes('jpeg') ? 'jpg' : 'png');
    return uploadPriceEvidenceBlob(file, ext);
  },

  async search(
    query: string,
    providers: string[],
    options: { preferExtension?: boolean } = {},
  ): Promise<{ results: MarketSearchResult[]; via: 'extension' | 'scraper'; warnings: string[] }> {
    const preferExtension = options.preferExtension !== false;

    if (preferExtension) {
      const extStatus = await this.detectExtension(600);
      if (extStatus.available) {
        const response = await sendExtensionBridgeRequest<{
          results?: MarketSearchResult[];
          warnings?: string[];
        }>('search', { query, providers }, 25000);
        return {
          results: Array.isArray(response?.results) ? response.results : [],
          via: 'extension',
          warnings: Array.isArray(response?.warnings) ? response.warnings : [],
        };
      }
    }

    if (!SCRAPER_URL) {
      throw new Error(
        'Instale ou ative a Extensão SIAGES no navegador para pesquisar em lojas diretamente, ou use o cadastro rápido por link + print (Ctrl+V).',
      );
    }

    const response = await fetch(`${SCRAPER_URL}/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SCRAPER_TOKEN ? { Authorization: `Bearer ${SCRAPER_TOKEN}` } : {}),
      },
      body: JSON.stringify({ query, providers }),
    });
    if (!response.ok) {
      throw new Error(`Erro ao conectar ao buscador de mercado (${response.status}).`);
    }
    const data = await response.json();
    return {
      results: (data.results || []) as MarketSearchResult[],
      via: 'scraper',
      warnings: [],
    };
  },

  async capture(
    url: string,
    cep?: string,
    options: { preferExtension?: boolean } = {},
  ): Promise<CaptureResult> {
    const preferExtension = options.preferExtension !== false;

    if (preferExtension) {
      const extStatus = await this.detectExtension(600);
      if (extStatus.available) {
        const captured = await sendExtensionBridgeRequest<{
          dataUrl: string;
          title?: string;
          price?: number | null;
          provider?: string;
          url?: string;
          capturedAt?: string;
          freight?: FreightResult;
        }>('capture-url', { url, cep: cep || '' }, 30000);

        if (!captured?.dataUrl) {
          throw new Error('A Extensão SIAGES não conseguiu capturar o print desta página.');
        }

        const imageUrl = await this.uploadEvidenceDataUrl(captured.dataUrl);
        return {
          imageUrl,
          title: captured.title,
          price: captured.price ?? null,
          provider: captured.provider,
          url: captured.url || url,
          capturedAt: captured.capturedAt || new Date().toISOString(),
          freight: captured.freight ?? {
            status: 'pending',
            total: null,
            cep: cep || '',
            text: 'Frete não detectado automaticamente.',
          },
        };
      }
    }

    if (!SCRAPER_URL) {
      throw new Error(
        'Extensão SIAGES não detectada. Ative a extensão para captura automática ou cole o print (Ctrl+V) manualmente.',
      );
    }

    const scraperResponse = await fetch(`${SCRAPER_URL}/capture`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SCRAPER_TOKEN ? { Authorization: `Bearer ${SCRAPER_TOKEN}` } : {}),
      },
      body: JSON.stringify({ url, cep: cep || '' }),
    });

    if (!scraperResponse.ok) {
      throw new Error(`Erro ao conectar ao capturador de evidências (${scraperResponse.status}).`);
    }

    const data = await scraperResponse.json();
    const base64Data: string = data.screenshot;
    if (!base64Data) {
      throw new Error('Não foi possível obter o print da evidência.');
    }

    const imageUrl = await this.uploadEvidenceDataUrl(base64Data);
    return {
      imageUrl,
      freight: (data.freight as FreightResult) ?? {
        status: 'pending',
        total: null,
        cep: cep || '',
        text: 'Frete não disponível.',
      },
    };
  },
};
