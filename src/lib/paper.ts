import { mulberry32, range } from './rng'

/**
 * Процедурне зерно паперу: 256×256, сірий шум 200–255 і ~70 коротких волокон.
 * Повертає object URL (blob), щоб не тягати величезний dataURL у CSS-змінній.
 */
export async function grainTexture(seed = 7): Promise<string> {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const rng = mulberry32(seed)

  const img = ctx.createImageData(size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + Math.floor(rng() * 56)
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let f = 0; f < 70; f++) {
    ctx.strokeStyle = `rgba(60, 45, 30, 0.08)`
    ctx.lineWidth = range(rng, 0.6, 1.3)
    let x = rng() * size
    let y = rng() * size
    let a = rng() * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let s = 0; s < 3; s++) {
      a += range(rng, -0.7, 0.7)
      const len = range(rng, 3, 9)
      x += Math.cos(a) * len
      y += Math.sin(a) * len
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL()), 'image/png')
  })
}

let grainPromise: Promise<string> | null = null

/** URL текстури зерна (генерується один раз). Для SVG-шаблонів. */
export function getGrainUrl(): Promise<string> {
  grainPromise ??= grainTexture()
  return grainPromise
}

/**
 * Те саме зерно, але як чорний шар із прозорістю 1 − g/255: звичайне накладання дає
 * рівно той самий результат, що й multiply, але без blend-режиму. Blend поверх
 * 3D-канвасів змушував телефон перескладати весь екран щокадру.
 */
async function grainAlpha(url: string): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  const ctx = c.getContext('2d')
  if (!ctx) return url
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height)
  const px = d.data
  for (let i = 0; i < px.length; i += 4) {
    const a = 255 - px[i]!
    px[i] = 40
    px[i + 1] = 28
    px[i + 2] = 18
    px[i + 3] = a
  }
  ctx.putImageData(d, 0, 0)
  return new Promise((resolve) => c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : c.toDataURL()), 'image/png'))
}

/** Ставить `--grain: url(...)` на :root (версія з прозорістю, без blend). */
export async function installGrain(): Promise<void> {
  const url = await getGrainUrl()
  if (!url) return
  const alpha = await grainAlpha(url).catch(() => '')
  if (alpha) document.documentElement.style.setProperty('--grain', `url("${alpha}")`)
}

const fmt = (n: number): string => `${Math.round(n * 100) / 100}%`

/**
 * Краї «від ножиць»: polygon() з ледь зсунутими кутами
 * і двома точками на кожному ребрі (≈⅓ і ⅔ ±5%) з невеликим відступом всередину.
 */
export function handcutClip(seed: number, amount = 1.4): string {
  const rng = mulberry32(seed)
  const corner = (): number => range(rng, 0, amount)
  const edge = (): number => range(rng, 0, amount * 0.72)
  const along = (base: number): number => base + range(rng, -5, 5)

  const pts: Array<[number, number]> = []
  // верх (зліва направо)
  pts.push([corner(), corner()])
  pts.push([along(33.3), edge()])
  pts.push([along(66.6), edge()])
  // правий бік (згори вниз)
  pts.push([100 - corner(), corner()])
  pts.push([100 - edge(), along(33.3)])
  pts.push([100 - edge(), along(66.6)])
  // низ (справа наліво)
  pts.push([100 - corner(), 100 - corner()])
  pts.push([along(66.6), 100 - edge()])
  pts.push([along(33.3), 100 - edge()])
  // лівий бік (знизу вгору)
  pts.push([corner(), 100 - corner()])
  pts.push([edge(), along(66.6)])
  pts.push([edge(), along(33.3)])

  return `polygon(${pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(', ')})`
}

/**
 * Перетворює контур з одним subpath на ламану з дрібним шумом — «вирізано ножицями».
 * Рахувати один раз (при mount), результат кешувати.
 */
export function roughenPath(d: string, step = 8, amp = 0.7, seed = 1): string {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.style.position = 'absolute'
  svg.style.visibility = 'hidden'
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('d', d)
  svg.appendChild(path)
  document.body.appendChild(svg)

  const rng = mulberry32(seed)
  const closed = /z\s*$/i.test(d.trim())
  const total = path.getTotalLength()
  const n = Math.max(3, Math.round(total / step))
  const out: string[] = []
  const last = closed ? n - 1 : n
  for (let i = 0; i <= last; i++) {
    const p = path.getPointAtLength((total * i) / n)
    const keepEnd = !closed && (i === 0 || i === n)
    const dx = keepEnd ? 0 : range(rng, -amp, amp)
    const dy = keepEnd ? 0 : range(rng, -amp, amp)
    out.push(`${i === 0 ? 'M' : 'L'}${(p.x + dx).toFixed(1)} ${(p.y + dy).toFixed(1)}`)
  }
  svg.remove()
  return out.join(' ') + (closed ? ' Z' : '')
}
