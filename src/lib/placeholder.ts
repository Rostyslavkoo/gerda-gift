// Фото-заглушки для розробки: теплий «плівковий» кадр із боке й засвітом.
import type { Memory } from '../content'
import { mulberry32, range } from './rng'

const PALETTES: Array<[string, string, string]> = [
  ['#f6c38b', '#d9785a', '#6b3a4a'],
  ['#ffd9a0', '#c98a6b', '#3d4a6b'],
  ['#f3b6a0', '#b8607a', '#3b2b4a'],
  ['#e9d3a1', '#8fa07a', '#3a4a3b'],
  ['#ffcf8a', '#e08a4a', '#5a3328'],
]

const cache = new Map<number, Promise<string>>()

async function draw(n: number): Promise<string> {
  const S = 600
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  if (!ctx) return ''
  const rng = mulberry32(1000 + n * 77)
  const [a, b, d] = PALETTES[n % PALETTES.length]!

  const g = ctx.createLinearGradient(0, 0, S * 0.4, S)
  g.addColorStop(0, a)
  g.addColorStop(0.55, b)
  g.addColorStop(1, d)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  // боке
  for (let i = 0; i < 26; i++) {
    const x = rng() * S
    const y = rng() * S * 0.8
    const r = range(rng, 12, 60)
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r)
    rg.addColorStop(0, `rgba(255, 240, 210, ${range(rng, 0.25, 0.55).toFixed(2)})`)
    rg.addColorStop(0.7, 'rgba(255, 230, 200, 0.12)')
    rg.addColorStop(1, 'rgba(255, 230, 200, 0)')
    ctx.fillStyle = rg
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // помаранчевий засвіт у куті
  const leak = ctx.createRadialGradient(S, 0, 0, S, 0, S * 0.7)
  leak.addColorStop(0, 'rgba(255, 120, 30, 0.75)')
  leak.addColorStop(0.5, 'rgba(255, 90, 20, 0.25)')
  leak.addColorStop(1, 'rgba(255, 90, 20, 0)')
  ctx.fillStyle = leak
  ctx.fillRect(0, 0, S, S)

  // віньєтка
  const v = ctx.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.75)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(20,10,5,0.55)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, S, S)

  // зерно
  const img = ctx.getImageData(0, 0, S, S)
  for (let i = 0; i < img.data.length; i += 4) {
    const k = (rng() - 0.5) * 28
    img.data[i] = Math.max(0, Math.min(255, img.data[i]! + k))
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + k))
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + k))
  }
  ctx.putImageData(img, 0, 0)

  // підпис (лише для розробки)
  try {
    await document.fonts.load('700 84px Caveat', 'фото 1')
  } catch {
    /* шрифт не обов'язковий */
  }
  ctx.fillStyle = 'rgba(255, 248, 235, 0.92)'
  ctx.font = '700 84px Caveat, cursive'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0,0,0,.35)'
  ctx.shadowBlur = 10
  ctx.fillText(`фото ${n + 1}`, S / 2, S / 2)

  return c.toDataURL('image/jpeg', 0.85)
}

let warned = false

/** URL фото спогаду: справжнє або згенерована заглушка. */
export function resolvePhoto(m: Memory, index: number): Promise<string> {
  if (m.photo) return Promise.resolve(m.photo)
  if (import.meta.env.PROD && !warned) {
    warned = true
    console.warn('[gerda] у content.ts лишились порожні фото — показуються заглушки')
  }
  let p = cache.get(index)
  if (!p) {
    p = draw(index)
    cache.set(index, p)
  }
  return p
}

/** Завантажити фото наперед (наступний спогад). */
export function preloadPhoto(m: Memory, index: number): void {
  void resolvePhoto(m, index).then((src) => {
    if (src && !src.startsWith('data:')) {
      const img = new Image()
      img.decoding = 'async'
      img.src = src
    }
  })
}
