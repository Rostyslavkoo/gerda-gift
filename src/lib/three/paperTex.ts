// Канвас-текстури паперу для 3D: силует фігури з «припуском», зерно, фото в контурі.
import { loadImage } from './util'
import { getGrainUrl } from '../paper'
import type { Memory } from '../../content'

let grainImg: Promise<HTMLImageElement | null> | null = null
export const grain = (): Promise<HTMLImageElement | null> => {
  grainImg ??= getGrainUrl().then((u) => (u ? loadImage(u).catch(() => null) : null))
  return grainImg
}

/** Папір у формі контуру d (координати 300×300), k — пікселів на одиницю; stroke — «припуск» (ширина обвідки). */
export function paperShape(
  ctx: CanvasRenderingContext2D,
  d: string,
  color: string,
  g: HTMLImageElement | null,
  k: number,
  stroke = 0,
): void {
  const p = new Path2D(d)
  ctx.save()
  ctx.scale(k, k)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = stroke
  ctx.lineJoin = 'round'
  ctx.fill(p)
  if (stroke) ctx.stroke(p)
  if (g) {
    ctx.globalCompositeOperation = 'multiply'
    ctx.globalAlpha = 0.38
    const pat = ctx.createPattern(g, 'repeat')
    if (pat) {
      ctx.fillStyle = pat
      ctx.strokeStyle = pat
      ctx.fill(p)
      if (stroke) ctx.stroke(p)
    }
  }
  ctx.restore()
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Фото «slice» у коробку box з вирівнюванням за focus, обрізане контуром d. */
export function photoInShape(
  ctx: CanvasRenderingContext2D,
  d: string,
  box: Box,
  img: HTMLImageElement,
  focus: Memory['focus'],
  k: number,
): void {
  ctx.save()
  ctx.scale(k, k)
  ctx.clip(new Path2D(d))
  const s = Math.max(box.w / img.naturalWidth, box.h / img.naturalHeight)
  const dw = img.naturalWidth * s
  const dh = img.naturalHeight * s
  const ay = focus === 'top' ? 0 : focus === 'bottom' ? 1 : 0.5
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, box.x + (box.w - dw) / 2, box.y + (box.h - dh) * ay, dw, dh)
  ctx.restore()
}
