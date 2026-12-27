/**
 * Kod pokoju w linku z zaproszeniem jest przekształcony, żeby nie było go widać
 * po skopiowaniu. To zasłonięcie przed wzrokiem, nie zabezpieczenie.
 */
const KEY = 'pyknijmy';
const mix = (s: string): string => [...s].map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ KEY.charCodeAt(i % KEY.length))).join('');

export const inviteHash = (code: string): string => `#/j/${btoa(mix(code)).replace(/=+$/, '')}`;

/** Kod pokoju z adresu `#/j/…` albo starszego `?code=`; '' gdy link jest zepsuty. */
export function inviteCode(path: string, params: URLSearchParams): string {
  let code = params.get('code') ?? '';
  if (path.startsWith('/j/')) {
    try {
      code = mix(atob(path.slice(3)));
    } catch {
      return '';
    }
  }
  code = code.toUpperCase();
  return /^[A-Z0-9]{4,5}$/.test(code) ? code : '';
}
