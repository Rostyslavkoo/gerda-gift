// «Замок» на подарунку: чарівне слово перевіряємо за хешем, щоб самого слова в білді не було.
// Це не захист (сайт статичний), а частина гри: щоб випадковий гість не відкрив подарунок.
const KEY = 'gerda.gate'

/** Регістр, пробіли, дефіси й підкреслення не важать. */
export function normalizeWord(s: string): string {
  return s.toLowerCase().replace(/[\s\-_–—.]+/g, '')
}

/** cyrb53: короткий детермінований хеш (не криптографія), 14 hex-символів. */
export function hashWord(s: string, seed = 6122026): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

export function checkWord(input: string, hash: string): boolean {
  return hashWord(normalizeWord(input)) === hash
}

export function gateOpen(hash: string): boolean {
  try {
    return window.localStorage.getItem(KEY) === hash
  } catch {
    return false
  }
}

export function rememberGate(hash: string): void {
  try {
    window.localStorage.setItem(KEY, hash)
  } catch {
    /* приватний режим — просто спитаємо ще раз наступного разу */
  }
}
