// Растеризація фрагментів живого SVG у канвас: SVG → <img> → canvas.
// У SVG-як-зображення не діють CSS-змінні, класи зі стилів і blob:-посилання — усе це підставляємо.
import { getGrainUrl } from './paper'

let grainData: Promise<string> | null = null
/** Зерно як data:-URL (blob: у SVG-зображенні не вантажиться). */
function grainDataUrl(): Promise<string> {
  grainData ??= getGrainUrl().then(async (url) => {
    if (!url) return ''
    const blob = await (await fetch(url)).blob()
    return new Promise<string>((resolve) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => resolve('')
      r.readAsDataURL(blob)
    })
  })
  return grainData
}

const rootStyle = (): CSSStyleDeclaration => getComputedStyle(document.documentElement)

/** Підставити var(--x) значеннями з :root. */
function resolveVars(markup: string, cs: CSSStyleDeclaration): string {
  return markup.replace(/var\((--[\w-]+)\)/g, (_, name: string) => cs.getPropertyValue(name).trim() || '#000')
}

/** Інлайн-стилі, які в живому DOM дають класи (svg-grain: multiply + opacity). */
function inlineClassStyles(root: Element): void {
  root.querySelectorAll('.svg-grain').forEach((el) => {
    el.setAttribute('style', 'mix-blend-mode:multiply;opacity:.38')
  })
  if (root.classList.contains('svg-grain')) root.setAttribute('style', 'mix-blend-mode:multiply;opacity:.38')
}

export interface RasterBox {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Намалювати елементи (клони) у канвас розміру box·scale.
 * defs — елемент <defs> джерела (фільтри, градієнти, патерни).
 */
export async function rasterize(
  parts: Element[],
  defs: Element | null,
  box: RasterBox,
  scale: number,
  wrapTransform = '',
): Promise<HTMLCanvasElement> {
  const cs = rootStyle()
  const grain = await grainDataUrl()
  const body = parts
    .map((el) => {
      const c = el.cloneNode(true) as Element
      inlineClassStyles(c)
      if (!c.classList.contains('svg-grain')) c.removeAttribute('style')
      c.removeAttribute('class')
      return c.outerHTML
    })
    .join('')
  let defsHtml = defs ? defs.outerHTML : ''
  if (grain) defsHtml = defsHtml.replace(/(href=")blob:[^"]+"/g, `$1${grain}"`)
  const w = Math.round(box.w * scale)
  const h = Math.round(box.h * scale)
  const markup = resolveVars(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}">${defsHtml}<g transform="${wrapTransform}">${body}</g></svg>`,
    cs,
  )
  const img = new Image()
  img.decoding = 'async'
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')?.drawImage(img, 0, 0, w, h)
  return canvas
}
