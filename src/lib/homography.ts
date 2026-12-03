// Перспективне відображення екран → площина: за чотирма кутами (як їх бачить браузер після CSS-3D)
// знаходимо гомографію квадрата в чотирикутник і обертаємо її.

export interface P2 {
  x: number
  y: number
}

/** Кути: [лівий верх, правий верх, правий низ, лівий низ] → функція екран → (u, v) ∈ [0,1]². */
export function screenToUnit(q: [P2, P2, P2, P2]): (x: number, y: number) => P2 {
  const [p0, p1, p2, p3] = q
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const dy3 = p0.y - p1.y + p2.y - p3.y
  let g = 0
  let h = 0
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9
    g = (dx3 * dy2 - dx2 * dy3) / det
    h = (dx1 * dy3 - dx3 * dy1) / det
  }
  const a = p1.x - p0.x + g * p1.x
  const b = p3.x - p0.x + h * p3.x
  const c = p0.x
  const d = p1.y - p0.y + g * p1.y
  const e = p3.y - p0.y + h * p3.y
  const f = p0.y
  // обернена матриця [[a b c] [d e f] [g h 1]] через ад'юнкту
  const A = e - f * h
  const B = c * h - b
  const C = b * f - c * e
  const D = f * g - d
  const E = a - c * g
  const F = c * d - a * f
  const G = d * h - e * g
  const H = b * g - a * h
  const I = a * e - b * d
  return (x, y) => {
    const w = G * x + H * y + I
    return { x: (A * x + B * y + C) / w, y: (D * x + E * y + F) / w }
  }
}
