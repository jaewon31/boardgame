const codePattern = /^[A-Z2-9]{8}$/;
export const isInviteCode = (code: string) => codePattern.test(code);

// 7-5 PLAY-01: a PC keyboard left in Korean (두벌식) or full-width mode turns the code's letters into Hangul or
// full-width characters, and a pasted code often carries spaces, a line break or the whole invite link. The field
// keeps exactly what was typed (rewriting it while an IME composes breaks the composition); only the submitted
// value is read back to the keys that were pressed. Validation (8 of A–Z/2–9) and the server check are unchanged.
const LEADS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', TAILS = 'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const KEYS: Record<string, string> = {
  ㄱ: 'r', ㄲ: 'R', ㄴ: 's', ㄷ: 'e', ㄸ: 'E', ㄹ: 'f', ㅁ: 'a', ㅂ: 'q', ㅃ: 'Q', ㅅ: 't', ㅆ: 'T', ㅇ: 'd', ㅈ: 'w', ㅉ: 'W', ㅊ: 'c', ㅋ: 'z', ㅌ: 'x', ㅍ: 'v', ㅎ: 'g',
  ㅏ: 'k', ㅐ: 'o', ㅑ: 'i', ㅒ: 'O', ㅓ: 'j', ㅔ: 'p', ㅕ: 'u', ㅖ: 'P', ㅗ: 'h', ㅛ: 'y', ㅜ: 'n', ㅠ: 'b', ㅡ: 'm', ㅣ: 'l',
  ㅘ: 'hk', ㅙ: 'ho', ㅚ: 'hl', ㅝ: 'nj', ㅞ: 'np', ㅟ: 'nl', ㅢ: 'ml',
  ㄳ: 'rt', ㄵ: 'sw', ㄶ: 'sg', ㄺ: 'fr', ㄻ: 'fa', ㄼ: 'fq', ㄽ: 'ft', ㄾ: 'fx', ㄿ: 'fv', ㅀ: 'fg', ㅄ: 'qt',
};
function hangulKeys(char: string): string {
  const code = char.charCodeAt(0) - 0xAC00;
  if (code >= 0 && code < 11172) {
    const tail = code % 28;
    return KEYS[LEADS[Math.floor(code / 588)]] + KEYS[VOWELS[Math.floor((code % 588) / 28)]] + (tail ? KEYS[TAILS[tail - 1]] : '');
  }
  return KEYS[char] ?? char;
}
/** The invite code a typed or pasted text stands for (upper case; may still be invalid — check with isInviteCode). */
export function normalizeInviteInput(text: string): string {
  const link = /\/join\/([^/?#\s]{8})(?:[/?#\s]|$)/.exec(text);
  const source = link ? link[1] : text;
  return [...source]
    .map(c => { const v = c.charCodeAt(0); return v >= 0xFF01 && v <= 0xFF5E ? String.fromCharCode(v - 0xFEE0) : c === '　' ? ' ' : c; })
    .map(hangulKeys).join('')
    .replace(/[\s\-_.]/g, '').toUpperCase();
}
export function inviteCode(url: string | null): string | null {
  if (!url || url.length > 2048) return null;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    let path: string;
    if (parsed.protocol === 'friendstable:' && parsed.host === 'join') path = parsed.pathname;
    else if (parsed.protocol === 'exp:' || parsed.protocol === 'exps:') {
      if (!parsed.pathname.startsWith('/--/join/')) return null;
      path = parsed.pathname.slice('/--/join'.length);
    } else if(parsed.protocol==='https:' || parsed.protocol==='http:') {
      if(!parsed.pathname.startsWith('/join/'))return null;
      path=parsed.pathname.slice('/join'.length);
    } else return null;
    const code = path.slice(1).toUpperCase();
    return codePattern.test(code) ? code : null;
  } catch { return null; }
}
export function webInviteUrl(code:string, origin:string, development=false):string {
  if(!codePattern.test(code))throw new Error('Invalid invite code');
  const url=new URL(origin);
  if(url.origin!==origin || (url.protocol!=='https:' && !(development&&url.protocol==='http:')))throw new Error('Invalid web app origin');
  return `${url.origin}/join/${code}`;
}
export function inviteUrl(code: string, expoHost?: string): string {
  if (!codePattern.test(code)) throw new Error('Invalid invite code');
  return expoHost ? 'exp://' + expoHost + '/--/join/' + code : 'friendstable://join/' + code;
}
