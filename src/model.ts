// ---------- Types ----------
export type Rect = [x: number, y: number, w: number, h: number] // normalized 0..1
export interface Layout { id: string; cells: Rect[] }
export interface Photo { id: string; url: string; w: number; h: number }
export interface Transform { s: number; tx: number; ty: number } // tx/ty = fraction of cell size
export interface CellState extends Transform { photoId: string | null }
export interface Ratio { id: string; w: number; h: number; label: string }

export const MAX_CELLS = 10
export const MAX_ZOOM = 8

export const RATIOS: Ratio[] = [
  { id: '1:1', w: 1, h: 1, label: 'مربع' },
  { id: '4:5', w: 4, h: 5, label: 'پست' },
  { id: '9:16', w: 9, h: 16, label: 'استوری' },
  { id: '3:4', w: 3, h: 4, label: '۳:۴' },
  { id: '2:3', w: 2, h: 3, label: '۲:۳' },
  { id: '4:3', w: 4, h: 3, label: '۴:۳' },
  { id: '16:9', w: 16, h: 9, label: 'افقی' },
]

export const emptyCell = (): CellState => ({ photoId: null, s: 1, tx: 0, ty: 0 })
export const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

// ---------- Layout generators ----------
function rows(counts: number[], weights?: number[]): Rect[] {
  const ws = weights ?? counts.map(() => 1)
  const total = ws.reduce((a, b) => a + b, 0)
  const out: Rect[] = []
  let y = 0
  counts.forEach((n, i) => {
    const h = ws[i] / total
    for (let j = 0; j < n; j++) out.push([j / n, y, 1 / n, h])
    y += h
  })
  return out
}
const cols = (counts: number[], weights?: number[]): Rect[] =>
  rows(counts, weights).map(([x, y, w, h]) => [y, x, h, w])

const t = 1 / 3
const bigPlus5: Rect[] = [
  [0, 0, 2 * t, 2 * t], [2 * t, 0, t, t], [2 * t, t, t, t],
  [0, 2 * t, t, t], [t, 2 * t, t, t], [2 * t, 2 * t, t, t],
]
const bigPlus3: Rect[] = [
  [0, 0, 1, 2 * t], [0, 2 * t, t, t], [t, 2 * t, t, t], [2 * t, 2 * t, t, t],
]
const q = 0.25
const bigPlus7: Rect[] = [
  [0, 0, 0.5, 0.5], [0.5, 0, q, q], [0.75, 0, q, q], [0.5, q, q, q], [0.75, q, q, q],
  [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5],
]

const DEFS: Rect[][] = [
  rows([1]),
  cols([1, 1]), rows([1, 1]), cols([1, 1], [2, 1]), rows([1, 1], [2, 1]),
  cols([1, 2]), rows([1, 2]), cols([1, 1, 1]), rows([1, 1, 1]), cols([2, 1]), rows([2, 1]), cols([1, 2], [2, 1]),
  rows([2, 2]), cols([1, 3], [2, 1]), bigPlus3, rows([1, 2, 1]), cols([1, 1, 1, 1]), rows([1, 1, 1, 1]), cols([2, 2], [2, 1]),
  rows([2, 3]), rows([3, 2]), cols([2, 3]), cols([1, 4], [2, 1]), rows([2, 1, 2]), rows([1, 2, 2]),
  rows([3, 3]), cols([3, 3]), rows([2, 2, 2]), bigPlus5, rows([1, 2, 3]), cols([1, 2, 3]),
  rows([3, 4]), rows([2, 3, 2]), rows([3, 1, 3]), cols([2, 3, 2]), bigPlus7,
  rows([4, 4]), cols([4, 4]), rows([3, 2, 3]), rows([2, 2, 2, 2]),
  rows([3, 3, 3]), rows([4, 1, 4]), rows([2, 3, 4]), cols([3, 3, 3]),
  rows([5, 5]), rows([3, 4, 3]), cols([5, 5]), rows([2, 2, 2, 2, 2]),
]

export const LAYOUTS_BY_COUNT: Record<number, Layout[]> = {}
DEFS.forEach((cells) => {
  const n = cells.length
  const list = (LAYOUTS_BY_COUNT[n] ??= [])
  list.push({ id: `${n}-${list.length}`, cells })
})
export const ALL_LAYOUTS = Object.values(LAYOUTS_BY_COUNT).flat()
export const getLayout = (id: string) => ALL_LAYOUTS.find((l) => l.id === id) ?? ALL_LAYOUTS[0]

// ---------- Geometry (shared by editor & exporter so output matches exactly) ----------
const E = 1e-6
/** gap & radius are in units of 1/1000 of the canvas' shorter side */
export function cellBox(r: Rect, W: number, H: number, gap: number) {
  const g = (gap / 1000) * Math.min(W, H)
  const iw = W - 2 * g, ih = H - 2 * g
  const [x, y, w, h] = r
  const left = g + x * iw + (x > E ? g / 2 : 0)
  const right = g + (x + w) * iw - (x + w < 1 - E ? g / 2 : 0)
  const top = g + y * ih + (y > E ? g / 2 : 0)
  const bottom = g + (y + h) * ih - (y + h < 1 - E ? g / 2 : 0)
  return { x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top) }
}
export const radiusPx = (radius: number, W: number, H: number, cw: number, ch: number) =>
  Math.min((radius / 1000) * Math.min(W, H), cw / 2, ch / 2)

/** keep image covering its cell */
export function clampT(v: Transform, cw: number, ch: number, iw: number, ih: number): Transform {
  const cover = Math.max(cw / iw, ch / ih)
  const s = clamp(v.s, 1, MAX_ZOOM)
  const mx = Math.max(0, (iw * cover * s - cw) / (2 * cw))
  const my = Math.max(0, (ih * cover * s - ch) / (2 * ch))
  return { s, tx: clamp(v.tx, -mx, mx), ty: clamp(v.ty, -my, my) }
}
