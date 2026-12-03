// Процедурні сніжинки-витинанки: «складаємо папір у 12 шарів і вирізаємо».
import { mulberry32, pick, range } from './rng'

const DEG = Math.PI / 180

/** Одна сніжинка → dataURL (PNG із прозорістю). S — розмір канвасу (2× розмір показу). */
export function makeSnowflake(seed: number, S = 128, shadow = true): string {
  const rng = mulberry32(seed)
  const cx = S / 2
  const cy = S / 2
  const R = 0.46 * S
  const delta = 0.7 * DEG
  const WEDGE = 30 * DEG

  // 1. клин від −δ до 30°+δ
  const wedge = document.createElement('canvas')
  wedge.width = wedge.height = S
  const w = wedge.getContext('2d')
  if (!w) return ''
  const apexAt0 = rng() < 0.5
  const n = rng() < 0.5 ? 5 : 6
  w.beginPath()
  w.moveTo(cx, cy)
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const a = -delta + t * (WEDGE + 2 * delta)
    const isApex = apexAt0 ? i === 0 : i === n - 1
    const r = isApex ? R : R * range(rng, 0.52, 0.94)
    w.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a))
  }
  w.closePath()
  w.fillStyle = '#f8f1e4'
  w.fill()

  // 2. дірки (destination-out)
  w.globalCompositeOperation = 'destination-out'
  w.fillStyle = '#000'
  const holes = 5 + Math.floor(rng() * 4)
  for (let h = 0; h < holes; h++) {
    const onFold = rng() < 0.35
    const a = onFold ? pick(rng, [0, WEDGE]) : range(rng, 6 * DEG, 24 * DEG)
    const dist = range(rng, 0.2, 0.82) * R
    const size = range(rng, 0.04, 0.095) * R
    const kind = pick(rng, ['circle', 'rhomb', 'tri'] as const)
    w.save()
    w.translate(cx, cy)
    w.rotate(a)
    w.translate(dist, 0)
    w.beginPath()
    if (kind === 'circle') {
      w.arc(0, 0, size, 0, Math.PI * 2)
    } else if (kind === 'rhomb') {
      // ромб, витягнутий уздовж радіуса
      w.moveTo(-size * 2, 0)
      w.lineTo(0, -size * 0.9)
      w.lineTo(size * 2, 0)
      w.lineTo(0, size * 0.9)
    } else {
      // трикутна насічка, вістрям до центру
      w.moveTo(size * 1.4, -size * 1.2)
      w.lineTo(size * 1.4, size * 1.2)
      w.lineTo(-size * 1.6, 0)
    }
    w.closePath()
    w.fill()
    w.restore()
  }
  if (rng() < 0.4) {
    w.beginPath()
    w.arc(cx, cy, range(rng, 0.05, 0.1) * R, 0, Math.PI * 2)
    w.fill()
  }

  // 3. збірка: 6 × (клин + дзеркальний клин)
  const tmp = document.createElement('canvas')
  tmp.width = tmp.height = S
  const t = tmp.getContext('2d')
  if (!t) return ''
  for (let k = 0; k < 6; k++) {
    t.save()
    t.translate(cx, cy)
    t.rotate(k * 60 * DEG)
    t.drawImage(wedge, -cx, -cy)
    t.scale(1, -1)
    t.drawImage(wedge, -cx, -cy)
    t.restore()
  }

  // 4. фінальний канвас із тінню
  const out = document.createElement('canvas')
  out.width = out.height = S
  const o = out.getContext('2d')
  if (!o) return ''
  if (shadow) {
    o.shadowColor = 'rgba(0,0,0,.28)'
    o.shadowBlur = 0.02 * S
    o.shadowOffsetY = 0.012 * S
  }
  o.drawImage(tmp, 0, 0)
  return out.toDataURL('image/png')
}

const SEEDS = [11, 23, 37, 41, 59, 73]
const cache = new Map<string, string[]>()

/** 6 варіантів із фіксованими сідами (генеруються один раз). flat — без тіні, для 3D. */
export function snowflakeVariants(flat = false, S = 128): string[] {
  const key = `${flat}-${S}`
  let v = cache.get(key)
  if (!v) {
    v = SEEDS.map((s) => makeSnowflake(s, S, !flat))
    cache.set(key, v)
  }
  return v
}
