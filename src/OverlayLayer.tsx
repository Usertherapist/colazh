import { useRef } from 'react'
import { Maximize2, X } from 'lucide-react'
import { clamp, type OverlayItem } from './model'

interface Props {
  items: OverlayItem[]
  selectedId: string | null
  sw: number
  sh: number
  onSelect: (id: string) => void
  onUpdate: (id: string, patch: Partial<OverlayItem>) => void
  onDelete: (id: string) => void
  onEditText: (id: string) => void
}

export default function OverlayLayer({ items, selectedId, sw, sh, onSelect, onUpdate, onDelete, onEditText }: Props) {
  const minSide = Math.min(sw, sh)

  return (
    <div className="overlay-layer">
      {items.map((item) => (
        <OverlayNode
          key={item.id}
          item={item}
          selected={selectedId === item.id}
          sw={sw}
          sh={sh}
          minSide={minSide}
          onSelect={onSelect}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onEditText={onEditText}
        />
      ))}
    </div>
  )
}

function OverlayNode({
  item, selected, sw, sh, minSide, onSelect, onUpdate, onDelete, onEditText,
}: {
  item: OverlayItem
  selected: boolean
  sw: number
  sh: number
  minSide: number
  onSelect: (id: string) => void
  onUpdate: (id: string, patch: Partial<OverlayItem>) => void
  onDelete: (id: string) => void
  onEditText: (id: string) => void
}) {
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const dragStart = useRef<{
    x: number; y: number; px: number; py: number
    scale: number; rot: number; dist: number; angle: number; moved: boolean
  } | null>(null)
  const lastTap = useRef(0)

  const handleStart = useRef<{
    cx: number; cy: number; startDist: number; startAngle: number; scale: number; rot: number
  } | null>(null)

  const onPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    onSelect(item.id)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const arr = [...pts.current.values()]
    if (arr.length === 1) {
      dragStart.current = {
        x: item.x, y: item.y, px: arr[0].x, py: arr[0].y,
        scale: item.scale, rot: item.rot, dist: 1, angle: 0, moved: false,
      }
    } else if (arr.length >= 2) {
      const [a, b] = arr
      dragStart.current = {
        x: item.x, y: item.y,
        px: (a.x + b.x) / 2, py: (a.y + b.y) / 2,
        scale: item.scale, rot: item.rot,
        dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        moved: true,
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !dragStart.current) return
    e.stopPropagation()
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const st = dragStart.current
    const arr = [...pts.current.values()]
    if (arr.length === 1) {
      const dx = arr[0].x - st.px
      const dy = arr[0].y - st.py
      if (!st.moved && Math.hypot(dx, dy) < 4) return
      st.moved = true
      onUpdate(item.id, {
        x: clamp(st.x + dx / sw, 0.04, 0.96),
        y: clamp(st.y + dy / sh, 0.04, 0.96),
      })
    } else if (arr.length >= 2) {
      const [a, b] = arr
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      onUpdate(item.id, {
        x: clamp(st.x + (mx - st.px) / sw, 0.04, 0.96),
        y: clamp(st.y + (my - st.py) / sh, 0.04, 0.96),
        scale: clamp(st.scale * (dist / st.dist), 0.35, 4.5),
        rot: st.rot + ((angle - st.angle) * 180) / Math.PI,
      })
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    e.stopPropagation()
    if (!pts.current.delete(e.pointerId)) return
    if (pts.current.size === 0) {
      const wasTap = dragStart.current && !dragStart.current.moved
      dragStart.current = null
      if (wasTap && item.kind === 'text') {
        const now = Date.now()
        if (now - lastTap.current < 320) onEditText(item.id)
        lastTap.current = now
      }
    }
  }

  // Corner handle for 1-finger / desktop scale + rotate
  const onHandleDown = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const parent = e.currentTarget.parentElement!
    const r = parent.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    handleStart.current = {
      cx, cy,
      startDist: Math.hypot(e.clientX - cx, e.clientY - cy) || 1,
      startAngle: Math.atan2(e.clientY - cy, e.clientX - cx),
      scale: item.scale,
      rot: item.rot,
    }
  }

  const onHandleMove = (e: React.PointerEvent) => {
    const st = handleStart.current
    if (!st) return
    e.stopPropagation()
    const dist = Math.hypot(e.clientX - st.cx, e.clientY - st.cy) || 1
    const angle = Math.atan2(e.clientY - st.cy, e.clientX - st.cx)
    onUpdate(item.id, {
      scale: clamp(st.scale * (dist / st.startDist), 0.35, 4.5),
      rot: st.rot + ((angle - st.startAngle) * 180) / Math.PI,
    })
  }

  const onHandleUp = (e: React.PointerEvent) => {
    e.stopPropagation()
    handleStart.current = null
  }

  const baseSize = minSide * (item.kind === 'sticker' ? 0.14 : 0.068)
  const hasBg = item.kind === 'text' && item.bg && item.bg !== 'transparent'

  return (
    <div
      className={`ov-item${selected ? ' sel' : ''}`}
      style={{
        left: `${item.x * 100}%`,
        top: `${item.y * 100}%`,
        transform: `translate(-50%, -50%) rotate(${item.rot}deg) scale(${item.scale})`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {item.kind === 'text' ? (
        <div
          className="ov-text"
          style={{
            fontSize: baseSize,
            color: item.color ?? '#ffffff',
            background: hasBg ? item.bg : 'transparent',
            fontWeight: item.bold ? 800 : 600,
            padding: hasBg ? `${baseSize * 0.22}px ${baseSize * 0.45}px` : `${baseSize * 0.12}px ${baseSize * 0.2}px`,
            borderRadius: baseSize * 0.32,
            textShadow: hasBg ? 'none' : '0 2px 10px rgba(0,0,0,0.55)',
          }}
        >
          {item.content}
        </div>
      ) : (
        <div className="ov-sticker" style={{ fontSize: baseSize, lineHeight: 1 }}>
          {item.content}
        </div>
      )}

      {selected && (
        <>
          <button
            className="ov-btn ov-del"
            style={{ transform: `scale(${1 / item.scale})` }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onDelete(item.id) }}
            aria-label="حذف"
          >
            <X size={13} strokeWidth={2.8} />
          </button>
          <div
            className="ov-btn ov-handle"
            style={{ transform: `scale(${1 / item.scale})` }}
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
            aria-label="تغییر اندازه و چرخش"
          >
            <Maximize2 size={12} strokeWidth={2.5} />
          </div>
        </>
      )}
    </div>
  )
}
