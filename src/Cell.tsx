import { useEffect, useLayoutEffect, useRef } from 'react'
import { Plus } from 'lucide-react'
import { clamp, clampT, effectiveSize, getFilterCss, MAX_ZOOM, type CellState, type Photo, type Transform } from './model'

interface Props {
  index: number
  x: number; y: number; w: number; h: number; radius: number
  photo?: Photo
  state: CellState
  selected: boolean
  swapTarget: boolean
  onTap: (i: number) => void
  onChange: (i: number, t: Transform) => void
  onDropPhoto: (i: number, photoId: string) => void
}

type Gesture = {
  mode: 'pan' | 'pinch'
  s: number; tx: number; ty: number
  px: number; py: number; dist: number; cx: number; cy: number
}

export default function Cell(p: Props) {
  const { photo, w, h, index, state } = p
  const ref = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const live = useRef<Transform>({ s: 1, tx: 0, ty: 0 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef<Gesture | null>(null)
  const moved = useRef(false)
  const raf = useRef(0)
  const props = useRef(p)
  props.current = p

  const rot = state.rot ?? 0
  const flipX = state.flipX ?? false
  const flipY = state.flipY ?? false
  const filterCss = getFilterCss(state.filter)

  const cover = photo ? (() => {
    const { ew, eh } = effectiveSize(photo.w, photo.h, rot)
    return Math.max(w / ew, h / eh)
  })() : 1

  const iw = photo ? photo.w * cover : 0
  const ih = photo ? photo.h * cover : 0
  const fix = (v: Transform) => (photo ? clampT(v, w, h, photo.w, photo.h, rot) : v)

  const apply = () => {
    const el = imgRef.current
    if (!el) return
    const { s, tx, ty } = live.current
    const sx = s * (flipX ? -1 : 1)
    const sy = s * (flipY ? -1 : 1)
    el.style.transform = `translate3d(${tx * w}px, ${ty * h}px, 0) scale(${sx}, ${sy}) rotate(${rot}deg) translate(-50%, -50%)`
  }

  const schedule = () => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(apply)
  }

  useLayoutEffect(() => {
    live.current = fix({ s: state.s, tx: state.tx, ty: state.ty })
    apply()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.s, state.tx, state.ty, rot, flipX, flipY, w, h, photo?.id])

  // Mouse-wheel / trackpad zoom (desktop)
  useEffect(() => {
    const el = ref.current
    if (!el || !photo) return
    let timer = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const mx = e.clientX - r.left - r.width / 2
      const my = e.clientY - r.top - r.height / 2
      const cur = live.current
      const ns = clamp(cur.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), 1, MAX_ZOOM)
      const qx = (mx - cur.tx * w) / cur.s, qy = (my - cur.ty * h) / cur.s
      live.current = fix({ s: ns, tx: (mx - ns * qx) / w, ty: (my - ns * qy) / h })
      schedule()
      clearTimeout(timer)
      timer = window.setTimeout(() => props.current.onChange(index, live.current), 180)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { el.removeEventListener('wheel', onWheel); clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, photo?.id, index, rot, flipX, flipY])

  const begin = () => {
    const arr = [...pts.current.values()]
    const r = ref.current!.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    if (arr.length >= 2) {
      const [a, b] = arr
      g.current = {
        mode: 'pinch', ...live.current,
        px: (a.x + b.x) / 2 - cx, py: (a.y + b.y) / 2 - cy,
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx, cy,
      }
      moved.current = true
    } else if (arr.length === 1) {
      g.current = { mode: 'pan', ...live.current, px: arr[0].x, py: arr[0].y, dist: 1, cx, cy }
    }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (!photo) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (pts.current.size === 0) moved.current = false
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    begin()
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const st = g.current
    if (!st) return
    const arr = [...pts.current.values()]
    if (st.mode === 'pan') {
      const dx = arr[0].x - st.px, dy = arr[0].y - st.py
      if (!moved.current && Math.hypot(dx, dy) < 5) return
      moved.current = true
      live.current = fix({ s: st.s, tx: st.tx + dx / w, ty: st.ty + dy / h })
    } else if (arr.length >= 2) {
      const [a, b] = arr
      const mx = (a.x + b.x) / 2 - st.cx, my = (a.y + b.y) / 2 - st.cy
      const ns = clamp((st.s * Math.hypot(a.x - b.x, a.y - b.y)) / st.dist, 1, MAX_ZOOM)
      const qx = (st.px - st.tx * w) / st.s, qy = (st.py - st.ty * h) / st.s
      live.current = fix({ s: ns, tx: (mx - ns * qx) / w, ty: (my - ns * qy) / h })
    }
    schedule()
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pts.current.delete(e.pointerId)) return
    if (pts.current.size === 0) {
      g.current = null
      if (moved.current) p.onChange(index, live.current)
      else p.onTap(index)
    } else begin()
  }

  return (
    <div
      ref={ref}
      className={`cell${p.selected ? ' sel' : ''}${p.swapTarget ? ' swap' : ''}${photo ? '' : ' empty'}`}
      style={{ left: p.x, top: p.y, width: w, height: h, borderRadius: p.radius }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={photo ? undefined : () => p.onTap(index)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const id = e.dataTransfer.getData('text/colazh-photo')
        if (id) { e.preventDefault(); p.onDropPhoto(index, id) }
      }}
    >
      {photo ? (
        <img
          ref={imgRef}
          src={photo.url}
          alt=""
          draggable={false}
          style={{ width: iw, height: ih, filter: filterCss === 'none' ? undefined : filterCss }}
        />
      ) : (
        <span className="plus"><Plus size={24} strokeWidth={2.2} /></span>
      )}
    </div>
  )
}
