import "@testing-library/jest-dom";

(globalThis as any).__DEV__ = true;

if (typeof window !== 'undefined') {
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});

document.elementFromPoint = document.elementFromPoint ?? (() => null);

// O jsdom nao mede texto; o editor (ProseMirror) pede essas medidas ao rolar ate o cursor.
Range.prototype.getClientRects = Range.prototype.getClientRects ?? (() => [] as unknown as DOMRectList);
Range.prototype.getBoundingClientRect = Range.prototype.getBoundingClientRect ?? (() => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) as DOMRect);
}
