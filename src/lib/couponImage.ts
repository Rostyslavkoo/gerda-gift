// Купон як картинка (PNG): паперова основа з живого SVG + тексти, переписані на canvas
// з тими самими шрифтами, розмірами й переносами, що й на сторінці. Без бібліотек.
import { rasterize } from './svgRaster'
import { getGrainUrl } from './paper'

export interface CouponImageOptions {
  /** рукописний підпис під купоном (з content.ts) */
  caption?: string
}

const OUT_W = 1600
const OUT_H = 1200

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = src
  })
}

/** Зсув елемента відносно предка без урахування transform (offset-ланцюжок). */
function offsetWithin(el: HTMLElement, root: HTMLElement): { x: number; y: number } {
  let x = 0
  let y = 0
  let cur: HTMLElement | null = el
  while (cur && cur !== root) {
    x += cur.offsetLeft
    y += cur.offsetTop
    cur = cur.offsetParent as HTMLElement | null
  }
  return { x, y }
}

/** Переноси як у браузері: ламаємо лише на звичайних пробілах (NBSP тримає слова разом). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

export async function renderCouponImage(main: HTMLElement, o: CouponImageOptions = {}): Promise<Blob> {
  const svg = main.querySelector('svg')
  if (!svg) throw new Error('no svg')
  const cs = getComputedStyle(document.documentElement)
  const mainW = main.offsetWidth
  const mainH = main.offsetHeight

  // купон займає ~80% ширини картинки
  const k = (OUT_W * 0.8) / mainW
  const unit = mainW / 312 // px на одиницю viewBox
  const pad = 12 // запас під тінь (одиниці viewBox)
  const paper = await rasterize(
    Array.from(svg.children).filter((c) => c.tagName.toLowerCase() !== 'defs'),
    svg.querySelector('defs'),
    { x: -pad, y: -pad, w: 312 + pad * 2, h: 200 + pad * 2 },
    unit * k,
  )

  // шрифти, якими набрано купон
  const texts = Array.from(main.querySelectorAll<HTMLElement>('.text p'))
  await Promise.all(
    texts.map((p) => {
      const s = getComputedStyle(p)
      return document.fonts.load(`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, p.textContent ?? '').catch(() => [])
    }),
  )

  const c = document.createElement('canvas')
  c.width = OUT_W
  c.height = OUT_H
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('no 2d')

  // крафтовий стіл + зерно
  ctx.fillStyle = cs.getPropertyValue('--kraft').trim() || '#c69c6d'
  ctx.fillRect(0, 0, OUT_W, OUT_H)
  const grainUrl = await getGrainUrl()
  if (grainUrl) {
    const g = await loadImg(grainUrl).catch(() => null)
    const pat = g ? ctx.createPattern(g, 'repeat') : null
    if (pat) {
      ctx.save()
      ctx.globalCompositeOperation = 'multiply'
      ctx.globalAlpha = 0.45
      ctx.fillStyle = pat
      ctx.fillRect(0, 0, OUT_W, OUT_H)
      ctx.restore()
    }
  }

  // купон з легким нахилом
  const cw = mainW * k
  const ch = mainH * k
  const capH = o.caption ? 120 : 0
  ctx.save()
  ctx.translate(OUT_W / 2, (OUT_H - capH) / 2 + 10)
  ctx.rotate((-2 * Math.PI) / 180)
  ctx.translate(-cw / 2, -ch / 2)
  ctx.drawImage(paper, -pad * unit * k, -pad * unit * k)

  ctx.textBaseline = 'top'
  for (const p of texts) {
    const s = getComputedStyle(p)
    const size = parseFloat(s.fontSize) * k
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`
    ctx.fillStyle = s.color
    const ls = parseFloat(s.letterSpacing)
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${Number.isFinite(ls) ? ls * k : 0}px`
    const lh = (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.1) * k
    const { x, y } = offsetWithin(p, main)
    const w = p.offsetWidth * k
    const lines = wrap(ctx, p.textContent ?? '', w + 1)
    // вертикально центруємо рядки в боксі абзацу (як line-height у CSS)
    const boxH = p.offsetHeight * k
    const top = y * k + (boxH - lh * lines.length) / 2
    lines.forEach((line, i) => {
      const lw = ctx.measureText(line).width
      const half = (lh - size) / 2
      ctx.fillText(line, x * k + (w - lw) / 2, top + i * lh + half)
    })
  }
  ctx.restore()

  if (o.caption) {
    const hand = cs.getPropertyValue('--font-hand').trim() || 'Caveat'
    await document.fonts.load(`700 64px ${hand}`, o.caption).catch(() => [])
    ctx.font = `700 64px ${hand}`
    ctx.fillStyle = cs.getPropertyValue('--ink').trim() || '#3b2b25'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(o.caption, OUT_W / 2, OUT_H - 90)
  }

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'))
}

/** Поділитись (iOS/Android: аркуш «Зберегти зображення») або завантажити файл. */
export async function saveImage(blob: Blob, fileName: string, title: string): Promise<void> {
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  const coarse = window.matchMedia('(pointer: coarse)').matches
  if (coarse && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title })
      return
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
