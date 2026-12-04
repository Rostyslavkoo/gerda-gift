// Рушій «різання» по контуру. Без Vue: отримує SVG-оверлей і сам додає в нього елементи.

export interface CutterOptions {
  svg: SVGSVGElement // оверлей; його viewBox задає координати
  d: string // контур
  closed: boolean // true — фігура, false — лінія (купон)
  radius?: number // допуск в одиницях viewBox
  samples?: number // 150 для фігур, 60 для лінії
  threshold?: number // 0.9
  debug?: boolean
  /** куди класти HTML-стружку (за замовчуванням — батьківський елемент svg) */
  shavingsParent?: HTMLElement
  /** перерахунок екранних координат у viewBox (напр. для аркуша, нахиленого в 3D); за замовчуванням — за прямокутником svg */
  toLocal?: (clientX: number, clientY: number) => { x: number; y: number }
  onProgress?: (p: number) => void
  onSnip?: (pt: { x: number; y: number }) => void // кожні ~5 нових точок: звук + стружка
  onDone: () => void
}
export interface Cutter {
  auto(): void
  destroy(): void
}

interface Pt {
  x: number
  y: number
}

const NS = 'http://www.w3.org/2000/svg'
const el = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  parent?.appendChild(node)
  return node
}

let uidCounter = 0

/** Відстань від точки p до відрізка ab. */
function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  const cx = a.x + t * dx - p.x
  const cy = a.y + t * dy - p.y
  return Math.sqrt(cx * cx + cy * cy)
}

const lerpAngle = (a: number, b: number, k: number): number => {
  let d = ((b - a + 540) % 360) - 180
  if (d < -180) d += 360
  return a + d * k
}

/** Ножиці: вістря в (0,0), дивляться вздовж +x, гвинт у (−30,0). */
function buildScissors(parent: SVGGElement, id: string): { a: SVGGElement; b: SVGGElement } {
  const root = el('g', { id }, parent)
  const blade = (sign: 1 | -1): string =>
    `M-33 ${1.2 * sign} C-22 ${-5 * sign} -10 ${-4 * sign} 0 ${-0.4 * sign} L-0.6 ${0.8 * sign} C-12 ${0.6 * sign} -22 ${1.6 * sign} -33 ${3.4 * sign} Z`
  const handle = (sign: 1 | -1): string =>
    `M-31 ${-1.5 * sign} C-36 ${-3 * sign} -39 ${-5 * sign} -41 ${-7.5 * sign}`
  const part = (bladeSign: 1 | -1): SVGGElement => {
    const g = el('g', {}, root)
    // ручка — з протилежного боку від свого леза (ножиці схрещені на гвинті)
    el('path', { d: handle((-bladeSign) as 1 | -1), stroke: 'var(--red-deep)', 'stroke-width': 4.6, 'stroke-linecap': 'round', fill: 'none' }, g)
    el('path', { d: handle((-bladeSign) as 1 | -1), stroke: 'var(--red)', 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none' }, g)
    el('circle', { cx: -48, cy: 10 * -bladeSign, r: 7, fill: 'none', stroke: 'var(--red-deep)', 'stroke-width': 5 }, g)
    el('circle', { cx: -48, cy: 10 * -bladeSign, r: 7, fill: 'none', stroke: 'var(--red)', 'stroke-width': 3.4 }, g)
    el('path', { d: blade(bladeSign), fill: '#e3e6ea', stroke: '#4d535b', 'stroke-width': 0.9, 'stroke-linejoin': 'round' }, g)
    el('path', { d: `M-30 ${1.6 * bladeSign} C-20 ${-2.2 * bladeSign} -10 ${-2 * bladeSign} -2 ${0.2 * bladeSign}`, stroke: '#ffffff', 'stroke-width': 0.8, fill: 'none', opacity: 0.8 }, g)
    return g
  }
  const a = part(1)
  const b = part(-1)
  el('circle', { cx: -30, cy: 0, r: 2.4, fill: '#7b828b', stroke: '#3f444a', 'stroke-width': 0.7 }, root)
  return { a, b }
}

export function createCutter(o: CutterOptions): Cutter {
  const svg = o.svg
  const vb = svg.viewBox.baseVal
  const radius = o.radius ?? 22
  const N = o.samples ?? (o.closed ? 150 : 60)
  const threshold = o.threshold ?? 0.9
  const uid = `cutter-${++uidCounter}`

  // ── елементи ───────────────────────────────────────
  const root = el('g', { class: 'cutter' }, svg)
  const defs = el('defs', {}, root)
  // тінь ножиць — розмитий силует окремим шаром: зсув показує, наскільки вони над папером
  const filter = el('filter', { id: `${uid}-sh`, x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs)
  el('feFlood', { 'flood-color': '#2a1d14', 'flood-opacity': 0.42, result: 'c' }, filter)
  el('feComposite', { in: 'c', in2: 'SourceAlpha', operator: 'in', result: 's' }, filter)
  el('feGaussianBlur', { in: 's', stdDeviation: 2.2 }, filter)

  const guide = el(
    'path',
    {
      d: o.d,
      class: 'cutter-guide',
      fill: 'none',
      stroke: 'var(--ink)',
      'stroke-opacity': 0.7,
      'stroke-width': 2.2,
      'stroke-dasharray': '7 6',
      'stroke-linecap': 'round',
    },
    root,
  )
  const L = guide.getTotalLength()
  const pts: Pt[] = []
  for (let i = 0; i < N; i++) {
    const p = guide.getPointAtLength(o.closed ? (L * i) / N : (L * i) / (N - 1))
    pts.push({ x: p.x, y: p.y })
  }
  const cut = new Array<boolean>(N).fill(false)
  let cutCount = 0

  const segGroup = el('g', { class: 'cutter-segments' }, root)
  const nSeg = o.closed ? N : N - 1
  const segs: SVGLineElement[] = []
  for (let i = 0; i < nSeg; i++) {
    const a = pts[i]!
    const b = pts[(i + 1) % N]!
    segs.push(
      el(
        'line',
        { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#2a1d14', 'stroke-width': 2.6, 'stroke-linecap': 'round', opacity: 0 },
        segGroup,
      ),
    )
  }

  const debugDots: SVGCircleElement[] = []
  if (o.debug) {
    const dg = el('g', {}, root)
    for (const p of pts) debugDots.push(el('circle', { cx: p.x, cy: p.y, r: 1.6, fill: '#2b6cb0' }, dg))
  }

  const startMarker = el('g', { class: 'cutter-start', transform: `translate(${pts[0]!.x} ${pts[0]!.y})` }, root)
  el('circle', { r: 9, fill: 'var(--gold)', opacity: 0.5, class: 'cutter-pulse' }, startMarker)
  el('circle', { r: 4.2, fill: 'var(--red)' }, startMarker)

  const shadowUse = el('use', { class: 'cutter-scissors', href: `#${uid}-sc`, filter: `url(#${uid}-sh)` }, root)
  const scissorsRoot = el('g', { class: 'cutter-scissors' }, root)
  const { a: bladeA, b: bladeB } = buildScissors(scissorsRoot, `${uid}-sc`)
  // «висота» ножиць над папером: 1 — висять, 0 — притиснуті (ріжуть)
  let lift = 1

  // ── стан ножиць ────────────────────────────────────
  const p1 = pts[1 % N]!
  let sx = pts[0]!.x
  let sy = pts[0]!.y
  let angle = (Math.atan2(p1.y - pts[0]!.y, p1.x - pts[0]!.x) * 180) / Math.PI
  let cutting = false
  let finished = false
  let autoRunning = false
  let prev: Pt | null = null
  let lastMoveAt = 0
  let sinceSnip = 0
  let raf = 0
  const timers: number[] = []

  const placeScissors = (): void => {
    const k = 1 + 0.07 * lift
    scissorsRoot.setAttribute('transform', `translate(${sx.toFixed(2)} ${sy.toFixed(2)}) rotate(${angle.toFixed(2)}) scale(${k.toFixed(3)})`)
    const ox = 1.5 + 7 * lift
    const oy = 2.5 + 11 * lift
    shadowUse.setAttribute('transform', `translate(${(sx + ox).toFixed(2)} ${(sy + oy).toFixed(2)}) rotate(${angle.toFixed(2)})`)
  }
  placeScissors()

  // клацання лез у rAF
  let lastOpen = ''
  const tick = (t: number): void => {
    const target = cutting || autoRunning ? 0 : 1
    if (Math.abs(lift - target) > 0.01) {
      lift += (target - lift) * 0.22
      placeScissors()
    }
    const active = (cutting || autoRunning) && t - lastMoveAt < 140
    const open = active ? 5 + 5 * Math.sin(t / 45) : 4
    // пишемо лише зміни: кожен запис перемальовує ножиці разом із розмитою тінню
    const os = open.toFixed(1)
    if (os !== lastOpen) {
      lastOpen = os
      bladeA.setAttribute("transform", `rotate(${(-open).toFixed(1)} -30 0)`)
      bladeB.setAttribute('transform', `rotate(${os} -30 0)`)
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)

  const moveScissorsTo = (p: Pt): void => {
    const dx = p.x - sx
    const dy = p.y - sy
    if (Math.hypot(dx, dy) > 1.5) {
      const target = (Math.atan2(dy, dx) * 180) / Math.PI
      angle = lerpAngle(angle, target, 0.35)
    }
    sx = p.x
    sy = p.y
    lastMoveAt = performance.now()
    placeScissors()
  }

  // ── стружка ────────────────────────────────────────
  const shavingsParent = o.shavingsParent ?? (svg.parentElement as HTMLElement | null)
  let svgSize: { w: number; h: number } | null = null
  const spawnShavings = (p: Pt): void => {
    if (!shavingsParent) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let px: number
    let py: number
    if (shavingsParent === svg.parentElement) {
      // у власних (можливо, нахилених у 3D) координатах батька: svg займає його повністю
      // розмір svg кешується на натисканні: читати clientWidth після змін DOM — перерахунок розкладки
      svgSize ??= { w: svg.clientWidth, h: svg.clientHeight }
      px = ((p.x - vb.x) / vb.width) * svgSize.w
      py = ((p.y - vb.y) / vb.height) * svgSize.h
    } else {
      const svgRect = svg.getBoundingClientRect()
      const parentRect = shavingsParent.getBoundingClientRect()
      px = svgRect.left - parentRect.left + ((p.x - vb.x) / vb.width) * svgRect.width
      py = svgRect.top - parentRect.top + ((p.y - vb.y) / vb.height) * svgRect.height
    }
    const count = 2 + Math.floor(Math.random() * 2)
    for (let i = 0; i < count; i++) {
      const s = document.createElement('span')
      s.className = 'shaving'
      const w = 3 + Math.random() * 5
      const h = 2 + Math.random() * 3
      s.style.cssText = `left:${px}px;top:${py}px;width:${w}px;height:${h}px`
      shavingsParent.appendChild(s)
      const dx = (Math.random() - 0.5) * 40
      const fall = 40 + Math.random() * 40
      const rot = (Math.random() - 0.5) * 540
      const anim = s.animate(
        [
          { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${fall}px)) rotate(${rot}deg)`, opacity: 0 },
        ],
        { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.3,.6,.6,1)' },
      )
      anim.onfinish = () => s.remove()
    }
  }

  // ── різання ────────────────────────────────────────
  const markCut = (i: number): void => {
    if (cut[i]) return
    cut[i] = true
    cutCount++
    debugDots[i]?.setAttribute('fill', '#e53e3e')
    const prevSeg = o.closed ? (i - 1 + N) % N : i - 1
    if (prevSeg >= 0 && cut[prevSeg]) segs[prevSeg]?.setAttribute('opacity', '1')
    const nextIdx = o.closed ? (i + 1) % N : i + 1
    if (i < nSeg && nextIdx < N && cut[nextIdx]) segs[i]?.setAttribute('opacity', '1')
  }

  const progress = (): number => cutCount / N

  const sweep = (a: Pt, b: Pt): void => {
    if (finished) return
    let fresh = 0
    let last: Pt | null = null
    for (let i = 0; i < N; i++) {
      if (cut[i]) continue
      const p = pts[i]!
      if (distToSegment(p, a, b) < radius) {
        markCut(i)
        fresh++
        last = p
      }
    }
    if (!fresh) return
    sinceSnip += fresh
    if (sinceSnip >= 5 && last) {
      sinceSnip = 0
      o.onSnip?.(last)
      spawnShavings(last)
    }
    o.onProgress?.(progress())
    if (progress() >= threshold) finish()
  }

  const finish = (): void => {
    if (finished) return
    finished = true
    cutting = false
    autoRunning = false
    root.classList.add('is-finishing')
    const rest: number[] = []
    for (let i = 0; i < N; i++) if (!cut[i]) rest.push(i)
    const total = 320
    const step = rest.length ? total / rest.length : 0
    rest.forEach((idx, k) => timers.push(window.setTimeout(() => markCut(idx), step * k)))
    timers.push(
      window.setTimeout(() => {
        root.classList.add('is-done')
        o.onProgress?.(1)
        o.onDone()
      }, total + 40),
    )
  }

  // ── події ──────────────────────────────────────────
  const toVB = (e: PointerEvent): Pt => {
    if (o.toLocal) return o.toLocal(e.clientX, e.clientY)
    const r = svg.getBoundingClientRect()
    return {
      x: vb.x + ((e.clientX - r.left) / r.width) * vb.width,
      y: vb.y + ((e.clientY - r.top) / r.height) * vb.height,
    }
  }
  let pointerId: number | null = null
  const onDown = (e: PointerEvent): void => {
    if (!e.isPrimary || finished || autoRunning) return
    e.preventDefault()
    pointerId = e.pointerId
    try {
      svg.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    cutting = true
    svgSize = null
    root.classList.add('is-active')
    const p = toVB(e)
    moveScissorsTo(p)
    sweep(p, p)
    prev = p
  }
  const onMove = (e: PointerEvent): void => {
    if (!e.isPrimary || finished || autoRunning) return
    const p = toVB(e)
    if (cutting && e.pointerId === pointerId && prev) sweep(prev, p)
    moveScissorsTo(p)
    prev = p
  }
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return
    pointerId = null
    cutting = false
    prev = null
  }
  svg.addEventListener('pointerdown', onDown)
  svg.addEventListener('pointermove', onMove)
  svg.addEventListener('pointerup', onUp)
  svg.addEventListener('pointercancel', onUp)
  svg.classList.add('cutter-svg')

  // ── «ріж за мене» ──────────────────────────────────
  const auto = (): void => {
    if (finished || autoRunning) return
    autoRunning = true
    cutting = false
    root.classList.add('is-active')
    // починаємо з найближчої до ножиць точки
    let startIdx = 0
    let best = Infinity
    for (let i = 0; i < N; i++) {
      const d = (pts[i]!.x - sx) ** 2 + (pts[i]!.y - sy) ** 2
      if (d < best) {
        best = d
        startIdx = i
      }
    }
    if (!o.closed) startIdx = 0
    const steps = o.closed ? N : N - 1
    const duration = 1600
    const t0 = performance.now()
    let done = 0
    let last: Pt = pts[startIdx]!
    const run = (t: number): void => {
      if (finished) return
      const target = Math.min(steps, Math.floor(((t - t0) / duration) * steps))
      while (done < target) {
        done++
        const p = pts[(startIdx + done) % N]!
        moveScissorsTo(p)
        sweep(last, p)
        last = p
      }
      if (done < steps && !finished) requestAnimationFrame(run)
      else finish()
    }
    requestAnimationFrame(run)
  }

  const destroy = (): void => {
    cancelAnimationFrame(raf)
    timers.forEach((t) => window.clearTimeout(t))
    svg.removeEventListener('pointerdown', onDown)
    svg.removeEventListener('pointermove', onMove)
    svg.removeEventListener('pointerup', onUp)
    svg.removeEventListener('pointercancel', onUp)
    svg.classList.remove('cutter-svg')
    root.remove()
    finished = true
  }

  return { auto, destroy }
}
