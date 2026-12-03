// Міст між основним бандлом і 3D-оверлеєм (сам three — в окремому чанку).
import { reactive } from 'vue'
import type { Overlay3D } from './three/overlay3d'

export const fx3d = reactive({ overlay: false })
let overlay: Overlay3D | null = null

export function setOverlay(o: Overlay3D | null): void {
  overlay = o
  fx3d.overlay = !!o
}

/** 3D-конфеті; false — оверлея нема, треба 2D-фолбек. */
export function confetti3d(count = 60, spread = 700): boolean {
  if (!overlay) return false
  overlay.confetti(count, spread)
  return true
}

export function setSnowDim3d(dim: boolean): void {
  overlay?.setSnowDim(dim)
}
