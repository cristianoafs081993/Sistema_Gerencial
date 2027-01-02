/**
 * SIAGES - Parser puro de ofertas e metadados de e-commerce para a Pesquisa de Preços.
 * Sem dependência de DOM para rodar no Service Worker da extensão e em testes Vitest.
 */
(function (root) {
  'use strict';

  function decodeHtmlEntities(input) {
    return String(input || '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripTags(input) {
    return decodeHtmlEntities(String(input || '').replace(/<[^>]*>/g, ' '));
  }

  function parseBrazilianPrice(raw) {
    if (typeof raw === 'number') {
      return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : null;
    }
    const text = String(raw || '').trim();
    if (!text) return null;
    const match = text.match(/(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})/);
    const token = match ? match[1] : text.replace(/[^\d.,]/g, '');
    if (!token) return null;
    let normalized = token;
    if (normalized.includes(',') && normalized.includes('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else if (normalized.includes(',')) {
      normalized = normalized.replace(',', '.');
    }
    const value = Number.parseFloat(normalized);
    return Number.isFinite(value) && value > 0 ? Number(value.toFixed(2)) : null;
  }

  function formatBrl(value) {
    return `R$ ${Number(value).toFixed(2).replace('.', ',')}`;
  }

  function inferProviderFromUrl(url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
      if (host.includes('amazon')) return { provider: 'amazon', displayLink: host };
      if (host.includes('mercadolivre')) return { provider: 'mercadolivre', displayLink: host };
      if (host.includes('kalunga')) return { provider: 'kalunga', displayLink: host };
      if (host.includes('magazineluiza') || host.includes('magalu')) return { provider: 'magalu', displayLink: host };
      if (host.includes('kabum')) return { provider: 'kabum', displayLink: host };
      if (host.includes('americanas')) return { provider: 'americanas', displayLink: host };
      if (host.includes('casasbahia')) return { provider: 'casasbahia', displayLink: host };
      if (host.includes('dell')) return { provider: 'dell', displayLink: host };
      if (host.includes('lenovo')) return { provider: 'lenovo', displayLink: host };
      return { provider: 'web', displayLink: host };
    } catch {
      return { provider: 'web', displayLink: 'internet' };
    }
  }

  function parseAmazonSearchHtml(html, limit = 8) {
    const results = [];
    const seen = new Set();
    const blocks = String(html || '').split(/data-component-type="s-search-result"/i).slice(1);

    for (const block of blocks) {
      if (results.length >= limit) break;
      const asinMatch = block.match(/data-asin="([A-Z0-9]{10})"/i) || block.match(/\/dp\/([A-Z0-9]{10})/i);
      const linkMatch = block.match(/href="(\/[^"]*\/dp\/[A-Z0-9]{10}[^"]*)"/i) || block.match(/href="(https:\/\/www\.amazon\.com\.br\/[^"]*\/dp\/[A-Z0-9]{10}[^"]*)"/i);
      const rawHref = linkMatch ? decodeHtmlEntities(linkMatch[1]) : (asinMatch ? `/dp/${asinMatch[1]}` : '');
      if (!rawHref) continue;

      const link = rawHref.startsWith('http') ? rawHref.split('?')[0] : `https://www.amazon.com.br${rawHref.split('?')[0]}`;
      if (seen.has(link)) continue;

      const titleMatch = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) || block.match(/alt="([^"]{8,220})"/i);
      const title = stripTags(titleMatch ? titleMatch[1] : '');
      if (!title || title.length < 4) continue;

      const wholeMatch = block.match(/class="a-price-whole"[^>]*>([\d.]+)/i);
      const fracMatch = block.match(/class="a-price-fraction"[^>]*>(\d{2})/i);
      const offscreenMatch = block.match(/class="a-offscreen"[^>]*>([^<]+)<\/span>/i);

      let numericPrice = null;
      if (wholeMatch) {
        const composed = `${wholeMatch[1].replace(/\./g, '')}.${fracMatch ? fracMatch[1] : '00'}`;
        numericPrice = parseBrazilianPrice(composed);
      }
      if (!numericPrice && offscreenMatch) {
        numericPrice = parseBrazilianPrice(offscreenMatch[1]);
      }
      if (!numericPrice) continue;

      const imgMatch = block.match(/class="s-image"[^>]*src="(https:\/\/[^"]+)"/i) || block.match(/src="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/i);

      seen.add(link);
      results.push({
        provider: 'amazon',
        title,
        link,
        displayLink: 'amazon.com.br',
        snippet: 'Oferta encontrada na Amazon Brasil',
        price: formatBrl(numericPrice),
        numericPrice,
        thumbnailLink: imgMatch ? decodeHtmlEntities(imgMatch[1]) : undefined,
      });
    }

    return results;
  }

  function parseMercadoLivreApiJson(json, limit = 8) {
    const items = Array.isArray(json?.results) ? json.results : [];
    const results = [];
    for (const item of items) {
      if (results.length >= limit) break;
      const numericPrice = parseBrazilianPrice(item?.price);
      const link = String(item?.permalink || '').trim();
      const title = String(item?.title || '').trim();
      if (!numericPrice || !link || !title) continue;
      results.push({
        provider: 'mercadolivre',
        title,
        link,
        displayLink: 'mercadolivre.com.br',
        snippet: item?.shipping?.free_shipping ? 'Frete grátis · Mercado Livre' : 'Oferta Mercado Livre',
        price: formatBrl(numericPrice),
        numericPrice,
        thumbnailLink: typeof item?.thumbnail === 'string' ? item.thumbnail.replace(/^http:\/\//, 'https://') : undefined,
      });
    }
    return results;
  }

  function parseGenericJsonLdOffers(html, baseUrl, provider, limit = 8) {
    const results = [];
    const seen = new Set();
    const { displayLink } = inferProviderFromUrl(baseUrl);
    const scriptRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let match;

    const pushProduct = (node) => {
      if (!node || typeof node !== 'object' || results.length >= limit) return;
      if (Array.isArray(node)) {
        node.forEach(pushProduct);
        return;
      }
      if (Array.isArray(node['@graph'])) {
        node['@graph'].forEach(pushProduct);
      }
      if (Array.isArray(node.itemListElement)) {
        node.itemListElement.forEach((el) => pushProduct(el?.item || el));
      }
      const typeVal = String(node['@type'] || '').toLowerCase();
      if (!typeVal.includes('product')) return;

      const title = decodeHtmlEntities(node.name || '');
      const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
      const numericPrice = parseBrazilianPrice(offers?.price ?? offers?.lowPrice ?? node.price);
      const rawUrl = String(offers?.url || node.url || '').trim();
      let link = rawUrl;
      if (link && !/^https?:\/\//i.test(link)) {
        try {
          link = new URL(link, baseUrl).toString();
        } catch {
          link = '';
        }
      }
      if (!title || !numericPrice || !link || seen.has(link)) return;
      seen.add(link);
      const rawImg = Array.isArray(node.image) ? node.image[0] : node.image;
      results.push({
        provider,
        title,
        link,
        displayLink,
        snippet: decodeHtmlEntities(node.description || `Oferta encontrada em ${displayLink}`).slice(0, 140),
        price: formatBrl(numericPrice),
        numericPrice,
        thumbnailLink: typeof rawImg === 'string' ? rawImg : undefined,
      });
    };

    while ((match = scriptRegex.exec(String(html || ''))) !== null && results.length < limit) {
      try {
        const parsed = JSON.parse(match[1].trim());
        pushProduct(parsed);
      } catch {
        // Ignora blocos JSON-LD inválidos
      }
    }

    return results;
  }

  function detectFreightFromText(text, cep = '') {
    const clean = String(text || '');
    if (/frete\s+gr[aá]tis|entrega\s+gr[aá]tis/i.test(clean)) {
      return { status: 'free', total: 0, cep, text: 'Frete grátis detectado na página.' };
    }
    const freightMatch = clean.match(/(?:frete|entrega)(?:(?!R\$)[^\n]){0,36}?R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i);
    if (freightMatch) {
      const value = parseBrazilianPrice(freightMatch[1]);
      if (value != null) {
        return { status: 'captured', total: value, cep, text: `Frete R$ ${value.toFixed(2).replace('.', ',')} detectado.` };
      }
    }
    return { status: 'pending', total: null, cep, text: 'Frete não detectado automaticamente.' };
  }

  const api = {
    decodeHtmlEntities,
    stripTags,
    parseBrazilianPrice,
    formatBrl,
    inferProviderFromUrl,
    parseAmazonSearchHtml,
    parseMercadoLivreApiJson,
    parseGenericJsonLdOffers,
    detectFreightFromText,
  };

  root.SiagesPriceResearchParser = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
