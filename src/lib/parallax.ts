// Джерело паралаксу для «діорами»: мишка/палець, нахил телефона (Android, без дозволів)
// і повільний дрейф, коли нічого не рухається. Значення x, y у межах −1…1, згладжені.

type Listener = (x: number, y: number) => void

const listeners = new Set<Listener>()
let raf = 0
let tx = 0
let ty = 0
let x = 0
let y = 0
let lastInput = -1e9
let baseBeta: number | null = null
let baseGamma: number | null = null

const clamp = (v: number): number => Math.max(-1, Math.min(1, v))

function onPointer(e: PointerEvent): void {
  if (!e.isPrimary) return
  tx = clamp((e.clientX / window.innerWidth) * 2 - 1)
  ty = clamp((e.clientY / window.innerHeight) * 2 - 1)
  lastInput = performance.now()
}

function onOrientation(e: DeviceOrientationEvent): void {
  if (e.beta === null || e.gamma === null) return
  baseBeta ??= e.beta
  baseGamma ??= e.gamma
  tx = clamp((e.gamma - baseGamma) / 18)
  ty = clamp((e.beta - baseBeta) / 18)
  lastInput = performance.now()
}

// iOS вимагає діалог дозволу для нахилу — не просимо, обходимось пальцем і дрейфом
type IOSOrientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }
const orientationWithoutPrompt = (): boolean =>
  typeof DeviceOrientationEvent !== 'undefined' &&
  typeof (DeviceOrientationEvent as IOSOrientation).requestPermission !== 'function'

function tick(t: number): void {
  // без вводу 3 с — м'який дрейф «вісімкою»
  if (t - lastInput > 3000) {
    tx = Math.sin(t / 5200) * 0.45
    ty = Math.sin(t / 3900) * 0.25
  }
  x += (tx - x) * 0.06
  y += (ty - y) * 0.06
  for (const fn of listeners) fn(x, y)
  raf = requestAnimationFrame(tick)
}

/** Підписка; перша підписка запускає джерело, остання відписка зупиняє. */
export function subscribeParallax(fn: Listener): () => void {
  listeners.add(fn)
  if (listeners.size === 1) {
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    if (orientationWithoutPrompt()) window.addEventListener('deviceorientation', onOrientation)
    raf = requestAnimationFrame(tick)
  }
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('deviceorientation', onOrientation)
      baseBeta = baseGamma = null
    }
  }
}
