// Легкі перевірки без three (в основному бандлі).

let cached: boolean | null = null

/** Чи можна показувати 3D: є WebGL і користувач не просив зменшити рух. */
export function can3D(): boolean {
  if (cached !== null) return cached
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return (cached = false)
  if (new URLSearchParams(window.location.search).get('flat') === '1') return (cached = false)
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    cached = !!gl
    ;(gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    cached = false
  }
  return cached
}

/**
 * Телефон/планшет: лише «необхідне» 3D (різання, гірлянда). Повноекранний 3D-сніг і 3D-вікно
 * на телефоні — головне джерело лагів, там їх заміняють легкі 2D-версії. ?full=1 — усе 3D.
 */
export const LITE =
  window.matchMedia('(pointer: coarse)').matches && new URLSearchParams(window.location.search).get('full') !== '1'

/** 3D для декорацій (сніг, вікно): лише не на телефоні. */
export function canDecor3D(): boolean {
  return !LITE && can3D()
}

/** Проміс із таймаутом: якщо 3D-чанк вантажиться задовго — лишаємо 2D. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), ms))])
}
