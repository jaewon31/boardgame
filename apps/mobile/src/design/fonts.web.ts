import { Asset } from 'expo-asset';

// Self-hosted @font-face (no CDN). font-display: swap never blocks first paint; the Hangul face is
// fetched only when Hangul is rendered and no installed Pretendard covers it (unicode-range + stack order).
const HANGUL_RANGE = 'U+1100-11FF, U+3000-303F, U+3130-318F, U+AC00-D7A3, U+FF01-FF5E';
type Face = { family: string; weight: number; src: unknown; format: string; range?: string };
export const webFontFaces: Face[] = [
  { family: 'TM Inter', weight: 400, src: require('../../assets/fonts/TMInter-Regular.otf'), format: 'opentype' },
  { family: 'TM Inter', weight: 500, src: require('../../assets/fonts/TMInter-Medium.otf'), format: 'opentype' },
  { family: 'TM Inter', weight: 600, src: require('../../assets/fonts/TMInter-SemiBold.otf'), format: 'opentype' },
  { family: 'TM Inter', weight: 700, src: require('../../assets/fonts/TMInter-Bold.otf'), format: 'opentype' },
  { family: 'TM Display', weight: 400, src: require('../../assets/fonts/LibreBaskerville-Regular.ttf'), format: 'truetype' },
  { family: 'TM Sans KR', weight: 400, src: require('../../assets/fonts/TMSansKR-Regular.woff'), format: 'woff', range: HANGUL_RANGE },
  { family: 'TM Sans KR', weight: 500, src: require('../../assets/fonts/TMSansKR-Medium.woff'), format: 'woff', range: HANGUL_RANGE },
  { family: 'TM Sans KR', weight: 700, src: require('../../assets/fonts/TMSansKR-Bold.woff'), format: 'woff', range: HANGUL_RANGE },
];
function url(source: unknown): string {
  if (typeof source === 'string') return source;
  if (source && typeof source === 'object' && 'uri' in source) return String((source as { uri: string }).uri);
  return Asset.fromModule(source as number).uri;
}
export function fontFaceCss(): string {
  return webFontFaces.map(f => `@font-face{font-family:"${f.family}";src:url("${url(f.src)}") format("${f.format}");` +
    `font-weight:${f.weight};font-style:normal;font-display:swap;${f.range ? `unicode-range:${f.range};` : ''}}`).join('\n');
}
export function loadDesignFonts(): Promise<void> {
  if (typeof document === 'undefined' || document.getElementById('tm-design-fonts')) return Promise.resolve();
  const style = document.createElement('style');
  style.id = 'tm-design-fonts';
  style.textContent = fontFaceCss();
  document.head.appendChild(style);
  return Promise.resolve();
}
/** Web never blocks rendering; system fallbacks show until the faces swap in. */
export function useDesignFonts(): boolean {
  void loadDesignFonts();
  return true;
}
