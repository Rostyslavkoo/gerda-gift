// Паперове конфеті: HTML-елементи з inline-SVG (серце, зірка, коло), WAAPI, потім remove.

const SHAPES = {
  heart: 'M12 21 C9 18.5 2 14 2 8.5 C2 5 4.5 3 7.2 3 C9.3 3 11 4.3 12 6.2 C13 4.3 14.7 3 16.8 3 C19.5 3 22 5 22 8.5 C22 14 15 18.5 12 21 Z',
  star: 'M12 1.6 L14.9 8.3 L22.1 8.9 L16.6 13.6 L18.3 20.7 L12 16.9 L5.7 20.7 L7.4 13.6 L1.9 8.9 L9.1 8.3 Z',
  circle: 'M12 3 A9 9 0 1 0 12.01 3 Z',
} as const
const COLORS = ['var(--red)', 'var(--paper)', 'var(--gold)'] as const

export interface ConfettiOptions {
  count?: number // ≤ 60
  /** скільки триває «викид» (поява нових шматочків), мс */
  spread?: number
}

export function confetti(parent: HTMLElement, o: ConfettiOptions = {}): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const count = Math.min(60, o.count ?? 60)
  const spread = o.spread ?? 600
  const shapeKeys = Object.keys(SHAPES) as Array<keyof typeof SHAPES>
  const W = parent.clientWidth
  const H = parent.clientHeight

  for (let i = 0; i < count; i++) {
    const kind = shapeKeys[i % shapeKeys.length]!
    const color = COLORS[(i * 7) % COLORS.length]!
    const size = 10 + Math.random() * 12
    const el = document.createElement('span')
    el.className = 'confetti-piece'
    el.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${SHAPES[kind]}" fill="${color}" stroke="rgba(0,0,0,.15)" stroke-width=".8"/></svg>`
    const x = Math.random() * W
    el.style.cssText = `position:absolute;left:${x}px;top:-30px;pointer-events:none;z-index:30`
    parent.appendChild(el)

    const fall = H + 60
    const sway = 20 + Math.random() * 40
    const dir = Math.random() < 0.5 ? -1 : 1
    const rot = (360 + Math.random() * 540) * dir
    const anim = el.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${sway * dir}px, ${fall * 0.3}px) rotate(${rot * 0.3}deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${-sway * dir}px, ${fall * 0.65}px) rotate(${rot * 0.65}deg)`, opacity: 1, offset: 0.65 },
        { transform: `translate(${sway * 0.5 * dir}px, ${fall}px) rotate(${rot}deg)`, opacity: 0.6 },
      ],
      {
        duration: 1500 + Math.random() * 1000,
        delay: Math.random() * spread,
        easing: 'cubic-bezier(.25,.4,.6,1)',
        fill: 'backwards',
      },
    )
    anim.onfinish = () => el.remove()
  }
}
