// ---------- Types ----------
export type Rect = [x: number, y: number, w: number, h: number] // normalized 0..1
export interface Layout { id: string; cells: Rect[] }
export interface Photo { id: string; url: string; w: number; h: number }
export interface Transform { s: number; tx: number; ty: number } // tx/ty = fraction of cell size

export interface CellState extends Transform {
  photoId: string | null
  rot: 0 | 90 | 180 | 270
  flipX: boolean
  flipY: boolean
  filter: string
}

export interface OverlayItem {
  id: string
  kind: 'text' | 'sticker'
  content: string
  x: number // 0..1 of stage width
  y: number // 0..1 of stage height
  scale: number
  rot: number // degrees
  color?: string
  bg?: string
  bold?: boolean
}

export interface Ratio { id: string; w: number; h: number; label: string }

export interface FilterDef {
  id: string
  label: string
  css: string
}

export interface Divider {
  id: string
  axis: 'v' | 'h' // 'v' = vertical line (drags horizontally), 'h' = horizontal line (drags vertically)
  pos: number // normalized x (for v) or y (for h)
  start: number // normalized y1 (for v) or x1 (for h)
  end: number // normalized y2 (for v) or x2 (for h)
  before: number[] // cell indices ending at pos
  after: number[] // cell indices starting at pos
}

export const MAX_CELLS = 10
export const MAX_ZOOM = 8
export const MIN_CELL = 0.12

export const RATIOS: Ratio[] = [
  { id: '1:1', w: 1, h: 1, label: 'مربع' },
  { id: '4:5', w: 4, h: 5, label: 'پست' },
  { id: '9:16', w: 9, h: 16, label: 'استوری' },
  { id: '3:4', w: 3, h: 4, label: '۳:۴' },
  { id: '2:3', w: 2, h: 3, label: '۲:۳' },
  { id: '4:3', w: 4, h: 3, label: '۴:۳' },
  { id: '16:9', w: 16, h: 9, label: 'افقی' },
]

export const FILTERS: FilterDef[] = [
  { id: 'none', label: 'اصلی', css: 'none' },
  { id: 'vivid', label: 'زنده', css: 'contrast(1.12) saturate(1.32) brightness(1.03)' },
  { id: 'warm', label: 'گرم', css: 'sepia(0.24) saturate(1.22) brightness(1.04) contrast(1.04)' },
  { id: 'cool', label: 'سرد', css: 'hue-rotate(-14deg) saturate(1.08) brightness(1.04) contrast(1.05)' },
  { id: 'vintage', label: 'رترو', css: 'sepia(0.38) contrast(0.95) brightness(1.04) saturate(0.88)' },
  { id: 'bw', label: 'سیاه‌سفید', css: 'grayscale(1) contrast(1.18) brightness(1.02)' },
  { id: 'fade', label: 'محو', css: 'contrast(0.86) brightness(1.1) saturate(0.82)' },
  { id: 'drama', label: 'دراماتیک', css: 'contrast(1.28) saturate(0.85) brightness(0.96)' },
  { id: 'rose', label: 'رز', css: 'sepia(0.18) hue-rotate(-25deg) saturate(1.25) brightness(1.03)' },
  { id: 'cinema', label: 'سینمایی', css: 'contrast(1.16) saturate(0.92) sepia(0.12) brightness(0.97)' },
]

export const getFilterCss = (id?: string) => FILTERS.find((f) => f.id === id)?.css ?? 'none'

export const STICKER_PACKS: { label: string; items: string[] }[] = [
  { label: 'محبوب', items: ['❤️', '✨', '🔥', '😍', '🎉', '🌸', '⭐', '💫', '🫶', '🦋', '☀️', '🌙'] },
  { label: 'احساس', items: ['🥰', '😎', '🤩', '🥳', '🥹', '😂', '🤍', '🖤', '💖', '💘', '💋', '👑'] },
  { label: 'سفر', items: ['✈️', '🏖️', '🏔️', '🌴', '🌊', '📸', '☕', '🍕', '🍦', '🚗', '🎈', '🎶'] },
  { label: 'تزئینی', items: ['🌿', '🌷', '🌹', '🍀', '🎀', '💎', '⚡', '🌈', '🕊️', '🧸', '🎂', '🏆'] },
]

export const emptyCell = (): CellState => ({
  photoId: null, s: 1, tx: 0, ty: 0, rot: 0, flipX: false, flipY: false, filter: 'none',
})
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
export const cloneRects = (rects: Rect[]): Rect[] => rects.map((r) => [r[0], r[1], r[2], r[3]])

// ---------- Geometry (shared by editor & exporter so output matches exactly) ----------
const E = 1e-4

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

/** Effective image dimensions after 90/270 deg rotation */
export function effectiveSize(iw: number, ih: number, rot: 0 | 90 | 180 | 270) {
  return rot === 90 || rot === 270 ? { ew: ih, eh: iw } : { ew: iw, eh: ih }
}

/** Keep rotated/scaled image covering its cell with zero empty corners */
export function clampT(
  v: Transform, cw: number, ch: number, iw: number, ih: number, rot: 0 | 90 | 180 | 270 = 0,
): Transform {
  const { ew, eh } = effectiveSize(iw, ih, rot)
  const cover = Math.max(cw / ew, ch / eh)
  const s = clamp(v.s, 1, MAX_ZOOM)
  const mx = Math.max(0, (ew * cover * s - cw) / (2 * cw))
  const my = Math.max(0, (eh * cover * s - ch) / (2 * ch))
  return { s, tx: clamp(v.tx, -mx, mx), ty: clamp(v.ty, -my, my) }
}

// ---------- Resizable dividers (airtight connected segments) ----------
export function computeDividers(rects: Rect[]): Divider[] {
  const out: Divider[] = []

  const extractAxis = (axis: 'v' | 'h') => {
    // Collect unique interior coordinates
    const coords: number[] = []
    for (const [x, y, w, h] of rects) {
      const a = axis === 'v' ? x : y
      const b = axis === 'v' ? x + w : y + h
      for (const c of [a, b]) {
        if (c > E && c < 1 - E && !coords.some((p) => Math.abs(p - c) < E)) coords.push(c)
      }
    }

    for (const pos of coords) {
      const before: number[] = []
      const after: number[] = []
      rects.forEach((r, idx) => {
        const start = axis === 'v' ? r[0] : r[1]
        const end = axis === 'v' ? r[0] + r[2] : r[1] + r[3]
        if (Math.abs(end - pos) < E) before.push(idx)
        if (Math.abs(start - pos) < E) after.push(idx)
      })
      if (!before.length || !after.length) continue

      const span = (idx: number): [number, number] =>
        axis === 'v' ? [rects[idx][1], rects[idx][1] + rects[idx][3]] : [rects[idx][0], rects[idx][0] + rects[idx][2]]
      const overlaps = (a: [number, number], b: [number, number]) =>
        Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > E

      // Find connected components between before and after cells sharing this line
      const visitedB = new Set<number>()
      const visitedA = new Set<number>()

      for (const startIdx of before) {
        if (visitedB.has(startIdx)) continue
        const compB: number[] = []
        const compA: number[] = []
        const queue: { side: 'b' | 'a'; idx: number }[] = [{ side: 'b', idx: startIdx }]
        visitedB.add(startIdx)

        while (queue.length) {
          const cur = queue.shift()!
          const curSpan = span(cur.idx)
          if (cur.side === 'b') {
            compB.push(cur.idx)
            for (const ai of after) {
              if (!visitedA.has(ai) && overlaps(curSpan, span(ai))) {
                visitedA.add(ai)
                queue.push({ side: 'a', idx: ai })
              }
            }
          } else {
            compA.push(cur.idx)
            for (const bi of before) {
              if (!visitedB.has(bi) && overlaps(curSpan, span(bi))) {
                visitedB.add(bi)
                queue.push({ side: 'b', idx: bi })
              }
            }
          }
        }

        if (!compB.length || !compA.length) continue
        const allSpans = [...compB, ...compA].map(span)
        const sMin = Math.min(...allSpans.map((s) => s[0]))
        const sMax = Math.max(...allSpans.map((s) => s[1]))
        out.push({
          id: `${axis}-${compB.sort().join(',')}-${compA.sort().join(',')}`,
          axis,
          pos,
          start: sMin,
          end: sMax,
          before: compB,
          after: compA,
        })
      }
    }
  }

  extractAxis('v')
  extractAxis('h')
  return out
}

export function applyDividerDelta(rects: Rect[], div: Divider, delta: number): Rect[] {
  const minDelta = -Math.min(...div.before.map((i) => (div.axis === 'v' ? rects[i][2] : rects[i][3]) - MIN_CELL))
  const maxDelta = Math.min(...div.after.map((i) => (div.axis === 'v' ? rects[i][2] : rects[i][3]) - MIN_CELL))
  const d = clamp(delta, minDelta, maxDelta)
  if (Math.abs(d) < 1e-6) return rects

  return rects.map((r, i) => {
    const next: Rect = [r[0], r[1], r[2], r[3]]
    if (div.before.includes(i)) {
      if (div.axis === 'v') next[2] += d
      else next[3] += d
    } else if (div.after.includes(i)) {
      if (div.axis === 'v') { next[0] += d; next[2] -= d }
      else { next[1] += d; next[3] -= d }
    }
    return next
  })
}
