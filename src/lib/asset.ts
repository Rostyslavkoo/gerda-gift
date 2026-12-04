/** Шлях до файлу з public/ з урахуванням base (сайт може жити в підпапці, напр. GitHub Pages). */
export function asset(p: string): string {
  if (!p || /^(https?:|data:|blob:)/.test(p)) return p
  return import.meta.env.BASE_URL + p.replace(/^\//, '')
}
