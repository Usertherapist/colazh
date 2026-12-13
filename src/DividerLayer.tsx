import { useRef, useState } from 'react'
import { applyDividerDelta, computeDividers, type Divider, type Rect } from './model'

interface Props {
  rects: Rect[]
  sw: number
  sh: number
  gap: number
  onResize: (next: Rect[]) => void
  onResizeEnd: () => void
}

export default function DividerLayer({ rects, sw, sh, gap, onResize, onResizeEnd }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const drag = useRef<{ div: Divider; startPos: number; startRects: Rect[] } | null>(null)

  const dividers = computeDividers(rects)
  const g = (gap / 1000) * Math.min(sw, sh)
  const iw = Math.max(1, sw - 2 * g)
  const ih = Math.max(1, sh - 2 * g)

  const onDown = (div: Divider) => (e: React.PointerEvent) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setActiveId(div.id)
    drag.current = {
      div,
      startPos: div.axis === 'v' ? e.clientX : e.clientY,
      startRects: rects.map((r) => [r[0], r[1], r[2], r[3]]),
    }
  }

  const onMove = (e: React.PointerEvent) => {
    const st = drag.current
    if (!st) return
    e.stopPropagation()
    const delta =
      st.div.axis === 'v'
        ? (e.clientX - st.startPos) / iw
        : (e.clientY - st.startPos) / ih
    onResize(applyDividerDelta(st.startRects, st.div, delta))
  }

  const onUp = (e: React.PointerEvent) => {
    if (!drag.current) return
    e.stopPropagation()
    drag.current = null
    setActiveId(null)
    onResizeEnd()
  }

  return (
    <>
      {dividers.map((div) => {
        const isV = div.axis === 'v'
        const HIT = 22
        const style: React.CSSProperties = isV
          ? {
              left: g + div.pos * iw - HIT / 2,
              top: g + div.start * ih + 8,
              width: HIT,
              height: Math.max(24, (div.end - div.start) * ih - 16),
            }
          : {
              left: g + div.start * iw + 8,
              top: g + div.pos * ih - HIT / 2,
              width: Math.max(24, (div.end - div.start) * iw - 16),
              height: HIT,
            }

        return (
          <div
            key={div.id}
            className={`divider ${isV ? 'div-v' : 'div-h'}${activeId === div.id ? ' active' : ''}`}
            style={style}
            onPointerDown={onDown(div)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <span className="div-pill" />
          </div>
        )
      })}
    </>
  )
}
