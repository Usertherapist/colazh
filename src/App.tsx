import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import {
  ArrowLeftRight, Check, Copy, Download, FlipHorizontal2, FlipVertical2,
  ImagePlus, Images, LayoutGrid, Plus, RectangleHorizontal, RotateCcw,
  RotateCw, Share2, Shuffle, SlidersHorizontal, Smile, Sparkles, Trash2,
  Type, Undo2, X,
} from 'lucide-react'
import Cell from './Cell'
import DividerLayer from './DividerLayer'
import OverlayLayer from './OverlayLayer'
import { renderCollage } from './exporter'
import { loadPhotos } from './images'
import {
  cellBox, cloneRects, emptyCell, FILTERS, getLayout,
  LAYOUTS_BY_COUNT, MAX_CELLS, radiusPx, RATIOS, STICKER_PACKS, uid,
  type CellState, type Layout, type OverlayItem, type Photo, type Rect, type Transform,
} from './model'

interface Doc {
  photos: Photo[]
  layoutId: string
  rects: Rect[]
  cells: CellState[]
  overlays: OverlayItem[]
}

type Tab = 'photos' | 'layout' | 'ratio' | 'filter' | 'style' | 'decorate'

const fa = (n: number) => n.toLocaleString('fa-IR')
const BG_COLORS = ['#ffffff', '#000000', '#f4ede4', '#18181f', '#ff5c8a', '#ffb84d', '#6c8cff', '#3ecf8e', '#c9b6ff']
const TEXT_COLORS = ['#ffffff', '#0f0f14', '#ff5c8a', '#ffb84d', '#6c8cff', '#3ecf8e', '#ffe066', '#c9b6ff']
const TEXT_BGS = [
  { id: 'transparent', label: 'بدون کادر', val: 'transparent' },
  { id: 'dark', label: 'تیره', val: 'rgba(15, 15, 20, 0.78)' },
  { id: 'light', label: 'روشن', val: 'rgba(255, 255, 255, 0.92)' },
  { id: 'pink', label: 'صورتی', val: '#ff5c8a' },
  { id: 'amber', label: 'طلایی', val: '#ffb84d' },
]
const QUALITIES = [
  { w: 1080, label: 'استاندارد' },
  { w: 1620, label: 'بالا' },
  { w: 2160, label: 'فوق‌العاده' },
]

function fill(d: Doc): Doc {
  const used = new Set(d.cells.map((c) => c.photoId).filter(Boolean))
  const unused = d.photos.filter((p) => !used.has(p.id))
  return {
    ...d,
    cells: d.cells.map((c) => (c.photoId || !unused.length ? c : { ...emptyCell(), photoId: unused.shift()!.id })),
  }
}

function withLayout(d: Doc, layoutId: string): Doc {
  const L = getLayout(layoutId)
  return fill({
    ...d,
    layoutId,
    rects: cloneRects(L.cells),
    cells: L.cells.map((_, i) => ({
      ...emptyCell(),
      photoId: d.cells[i]?.photoId ?? null,
      rot: d.cells[i]?.rot ?? 0,
      flipX: d.cells[i]?.flipX ?? false,
      flipY: d.cells[i]?.flipY ?? false,
      filter: d.cells[i]?.filter ?? 'none',
    })),
  })
}

export default function App() {
  const initLayout = LAYOUTS_BY_COUNT[4][0]
  const [doc, setDoc] = useState<Doc>(() => ({
    photos: [],
    layoutId: initLayout.id,
    rects: cloneRects(initLayout.cells),
    cells: initLayout.cells.map(emptyCell),
    overlays: [],
  }))
  const [history, setHistory] = useState<Doc[]>([])

  const [ratioId, setRatioId] = useState('4:5')
  const [gap, setGap] = useState(12)
  const [radius, setRadius] = useState(8)
  const [bg, setBg] = useState('#ffffff')
  const [tab, setTab] = useState<Tab>('layout')
  const [decorateMode, setDecorateMode] = useState<'text' | 'sticker'>('text')
  const [stickerPack, setStickerPack] = useState(0)
  const [countView, setCountView] = useState(4)
  const [selected, setSelected] = useState<number | null>(null)
  const [selectedOv, setSelectedOv] = useState<string | null>(null)
  const [swapFrom, setSwapFrom] = useState<number | null>(null)
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [newTextModal, setNewTextModal] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)
  const targetRef = useRef<number | null>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState({ w: 320, h: 400 })
  const resizeSnapRef = useRef<Doc | null>(null)

  const ratio = RATIOS.find((r) => r.id === ratioId)!
  const photoMap = useMemo(() => new Map(doc.photos.map((p) => [p.id, p])), [doc.photos])
  const usedIds = useMemo(() => new Set(doc.cells.map((c) => c.photoId)), [doc.cells])

  const commit = useCallback((updater: (d: Doc) => Doc) => {
    setDoc((prev) => {
      const next = updater(prev)
      if (next === prev) return prev
      setHistory((h) => [...h.slice(-24), prev])
      return next
    })
  }, [])

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h
      const prev = h[h.length - 1]
      setDoc(prev)
      setSelected(null)
      setSelectedOv(null)
      setSwapFrom(null)
      return h.slice(0, -1)
    })
  }

  useLayoutEffect(() => {
    const el = areaRef.current!
    const ro = new ResizeObserver(([e]) => setArea({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const r = ratio.w / ratio.h
  const sw = Math.max(50, Math.floor(Math.min(area.w, area.h * r)))
  const sh = Math.max(50, Math.floor(sw / r))

  const flash = useCallback((m: string) => {
    setToast(m)
    window.setTimeout(() => setToast(''), 2200)
  }, [])

  // ---------- Photos ----------
  const addFiles = useCallback(async (files: FileList | File[]) => {
    setLoading(true)
    const loaded = await loadPhotos(files)
    setLoading(false)
    if (!loaded.length) { flash('فایل تصویری معتبری پیدا نشد'); return }
    const target = targetRef.current
    targetRef.current = null
    commit((d) => {
      let nd: Doc = { ...d, photos: [...d.photos, ...loaded] }
      if (target != null && nd.cells[target]) {
        const cells = [...nd.cells]
        cells[target] = { ...emptyCell(), photoId: loaded[0].id }
        nd = { ...nd, cells }
      }
      nd = fill(nd)
      const total = Math.min(nd.photos.length, MAX_CELLS)
      if (nd.cells.length < total && target == null) {
        nd = withLayout(nd, LAYOUTS_BY_COUNT[total][0].id)
        setCountView(total)
      }
      return nd
    })
  }, [commit, flash])

  const pick = (target: number | null = null, multiple = true) => {
    targetRef.current = target
    const el = fileRef.current!
    el.multiple = multiple
    el.value = ''
    el.click()
  }

  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (e.dataTransfer?.files.length) { e.preventDefault(); targetRef.current = null; addFiles(e.dataTransfer.files) }
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [addFiles])

  const removePhoto = (id: string) => {
    const p = photoMap.get(id)
    if (p) URL.revokeObjectURL(p.url)
    commit((d) => ({
      ...d,
      photos: d.photos.filter((x) => x.id !== id),
      cells: d.cells.map((c) => (c.photoId === id ? emptyCell() : c)),
    }))
  }

  const assign = (cellIdx: number, photoId: string) => {
    commit((d) => {
      const cells = [...d.cells]
      const prev = cells.findIndex((c) => c.photoId === photoId)
      if (prev === cellIdx) return d
      if (prev >= 0) cells[prev] = { ...emptyCell(), photoId: cells[cellIdx].photoId }
      cells[cellIdx] = { ...emptyCell(), photoId }
      return { ...d, cells }
    })
  }

  const onTrayTap = (photoId: string) => {
    if (selected != null) { assign(selected, photoId); return }
    const empty = doc.cells.findIndex((c) => !c.photoId)
    if (empty >= 0) assign(empty, photoId)
    else flash('اول یک خانه از کادر رو انتخاب کن')
  }

  // ---------- Cells ----------
  const onTapCell = (i: number) => {
    setSelectedOv(null)
    if (swapFrom != null) {
      if (swapFrom !== i) {
        commit((d) => {
          const cells = [...d.cells]
          ;[cells[swapFrom], cells[i]] = [{ ...cells[i] }, { ...cells[swapFrom] }]
          return { ...d, cells }
        })
        setSelected(i)
      }
      setSwapFrom(null)
      return
    }
    if (!doc.cells[i]?.photoId) { setSelected(i); pick(i, true); return }
    setSelected((s) => (s === i ? null : i))
  }

  const onTransformCell = useCallback((i: number, t: Transform) => {
    setDoc((d) => {
      const cells = [...d.cells]
      cells[i] = { ...cells[i], ...t }
      return { ...d, cells }
    })
  }, [])

  const patchCell = (i: number, patch: Partial<CellState>) => {
    commit((d) => {
      const cells = [...d.cells]
      cells[i] = { ...cells[i], ...patch }
      return { ...d, cells }
    })
  }

  const rotateCell = (i: number) => {
    const cur = doc.cells[i]?.rot ?? 0
    const next = ((cur + 90) % 360) as 0 | 90 | 180 | 270
    patchCell(i, { rot: next, tx: 0, ty: 0 })
  }

  const flipCell = (i: number, axis: 'x' | 'y') => {
    const c = doc.cells[i]
    if (!c) return
    patchCell(i, axis === 'x' ? { flipX: !c.flipX } : { flipY: !c.flipY })
  }

  const resetCell = (i: number) =>
    patchCell(i, { s: 1, tx: 0, ty: 0, rot: 0, flipX: false, flipY: false, filter: 'none' })

  const clearCell = (i: number) =>
    commit((d) => { const cells = [...d.cells]; cells[i] = emptyCell(); return { ...d, cells } })

  // ---------- Filters ----------
  const applyFilter = (filterId: string, all = false) => {
    commit((d) => ({
      ...d,
      cells: d.cells.map((c, idx) =>
        all || selected == null || idx === selected ? { ...c, filter: filterId } : c,
      ),
    }))
    if (all) flash('فیلتر به همه عکس‌ها اعمال شد')
  }

  // ---------- Dividers (resizable cells) ----------
  const onResizeRects = (nextRects: Rect[]) => {
    if (!resizeSnapRef.current) resizeSnapRef.current = doc
    setDoc((d) => ({ ...d, rects: nextRects }))
  }
  const onResizeEnd = () => {
    if (resizeSnapRef.current) {
      const snap = resizeSnapRef.current
      resizeSnapRef.current = null
      setHistory((h) => [...h.slice(-24), snap])
    }
  }
  const resetGridProportions = () => {
    const L = getLayout(doc.layoutId)
    commit((d) => ({ ...d, rects: cloneRects(L.cells) }))
    flash('اندازه خونه‌ها به حالت اولیه برگشت')
  }

  // ---------- Layouts & Ratio ----------
  const chooseLayout = (L: Layout) => {
    commit((d) => withLayout(d, L.id))
    setSelected(null)
    setSwapFrom(null)
  }

  const chooseRatio = (id: string) => {
    setRatioId(id)
    setDoc((d) => ({ ...d, cells: d.cells.map((c) => ({ ...c, s: 1, tx: 0, ty: 0 })) }))
  }

  const shuffle = () => {
    commit((d) => {
      const ids = d.cells.map((c) => c.photoId)
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
      return { ...d, cells: ids.map((photoId, idx) => ({ ...d.cells[idx], photoId, s: 1, tx: 0, ty: 0 })) }
    })
  }

  // ---------- Overlays (Text & Stickers) ----------
  const addSticker = (emoji: string) => {
    const item: OverlayItem = {
      id: uid(), kind: 'sticker', content: emoji,
      x: 0.5, y: 0.5, scale: 1, rot: 0,
    }
    commit((d) => ({ ...d, overlays: [...d.overlays, item] }))
    setSelected(null)
    setSelectedOv(item.id)
  }

  const addText = (content: string, color: string, bgCol: string, bold: boolean) => {
    const trimmed = content.trim()
    if (!trimmed) return
    const item: OverlayItem = {
      id: uid(), kind: 'text', content: trimmed,
      x: 0.5, y: 0.5, scale: 1, rot: 0,
      color, bg: bgCol, bold,
    }
    commit((d) => ({ ...d, overlays: [...d.overlays, item] }))
    setSelected(null)
    setSelectedOv(item.id)
    setNewTextModal(false)
  }

  const updateOverlay = useCallback((id: string, patch: Partial<OverlayItem>) => {
    setDoc((d) => ({
      ...d,
      overlays: d.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }))
  }, [])

  const deleteOverlay = (id: string) => {
    commit((d) => ({ ...d, overlays: d.overlays.filter((o) => o.id !== id) }))
    setSelectedOv((cur) => (cur === id ? null : cur))
  }

  const duplicateOverlay = (id: string) => {
    const orig = doc.overlays.find((o) => o.id === id)
    if (!orig) return
    const copy: OverlayItem = {
      ...orig, id: uid(),
      x: Math.min(0.88, orig.x + 0.06),
      y: Math.min(0.88, orig.y + 0.06),
    }
    commit((d) => ({ ...d, overlays: [...d.overlays, copy] }))
    setSelectedOv(copy.id)
  }

  const hasPhotos = doc.photos.length > 0
  const sel = selected != null && selected < doc.cells.length ? selected : null
  const activeOverlay = selectedOv ? doc.overlays.find((o) => o.id === selectedOv) ?? null : null
  const editingOverlay = editingTextId ? doc.overlays.find((o) => o.id === editingTextId) ?? null : null

  // Thumbnail for filter preview
  const previewPhoto = (sel != null && doc.cells[sel]?.photoId ? photoMap.get(doc.cells[sel].photoId!) : undefined)
    ?? doc.photos[0]
  const currentFilter = sel != null ? (doc.cells[sel]?.filter ?? 'none') : (doc.cells[0]?.filter ?? 'none')

  return (
    <div className="app">
      {/* Top Header */}
      <header className="top">
        <div className="brand">
          <img src="/icon.svg" alt="Colazh" />
          <span>Colazh</span>
        </div>
        <div className="top-actions">
          {hasPhotos && (
            <button
              className="icon-btn"
              disabled={!history.length}
              onClick={undo}
              title="برگشت"
              aria-label="برگشت"
            >
              <Undo2 size={18} />
            </button>
          )}
          <button
            className="btn primary save-btn"
            disabled={!hasPhotos}
            onClick={() => { setSelected(null); setSelectedOv(null); setExportOpen(true) }}
          >
            <Download size={16} strokeWidth={2.5} />
            <span>ذخیره</span>
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main
        className="stage-area"
        ref={areaRef}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            setSelected(null)
            setSelectedOv(null)
            setSwapFrom(null)
          }
        }}
      >
        {!hasPhotos ? (
          <div className="hero">
            <div className="hero-art">
              <span className="h1" />
              <span className="h2" />
              <span className="h3" />
            </div>
            <h1>کلاژ خودتو حرفه‌ای بساز</h1>
            <p>عکس‌ها رو انتخاب کن، کادرها رو به دلخواه تغییر سایز بده، فیلتر و متن بذار و خروجی باکیفیت بگیر.</p>
            <div className="hero-tags">
              <span>تغییر سایز کادر</span>
              <span>فیلتر و چرخش</span>
              <span>متن و استیکر</span>
              <span>خروجی ۲K</span>
            </div>
            <button className="btn primary big hero-cta" onClick={() => pick(null)}>
              <Plus size={20} strokeWidth={2.6} />
              <span>{loading ? 'در حال بارگذاری…' : 'انتخاب عکس‌ها'}</span>
            </button>
          </div>
        ) : (
          <div className="stage" style={{ width: sw, height: sh, background: bg }}>
            {doc.rects.map((rect, i) => {
              const b = cellBox(rect, sw, sh, gap)
              const st = doc.cells[i] ?? emptyCell()
              return (
                <Cell
                  key={`${doc.layoutId}-${i}`}
                  index={i}
                  x={b.x} y={b.y} w={b.w} h={b.h}
                  radius={radiusPx(radius, sw, sh, b.w, b.h)}
                  photo={st.photoId ? photoMap.get(st.photoId) : undefined}
                  state={st}
                  selected={sel === i}
                  swapTarget={swapFrom != null && swapFrom !== i}
                  onTap={onTapCell}
                  onChange={onTransformCell}
                  onDropPhoto={assign}
                />
              )
            })}

            <DividerLayer
              rects={doc.rects}
              sw={sw}
              sh={sh}
              gap={gap}
              onResize={onResizeRects}
              onResizeEnd={onResizeEnd}
            />

            <OverlayLayer
              items={doc.overlays}
              selectedId={selectedOv}
              sw={sw}
              sh={sh}
              onSelect={(id) => { setSelected(null); setSwapFrom(null); setSelectedOv(id) }}
              onUpdate={updateOverlay}
              onDelete={deleteOverlay}
              onEditText={(id) => setEditingTextId(id)}
            />
          </div>
        )}
      </main>

      {/* Contextual Action Bar */}
      <div className="cellbar">
        {swapFrom != null ? (
          <>
            <span className="hint accent-text">خونه‌ی مقصد رو لمس کن</span>
            <button className="chip" onClick={() => setSwapFrom(null)}>لغو</button>
          </>
        ) : activeOverlay ? (
          <>
            {activeOverlay.kind === 'text' && (
              <button className="chip" onClick={() => setEditingTextId(activeOverlay.id)}>
                <Type size={14} /> ویرایش متن
              </button>
            )}
            <button className="chip" onClick={() => duplicateOverlay(activeOverlay.id)}>
              <Copy size={14} /> کپی
            </button>
            <button className="chip" onClick={() => updateOverlay(activeOverlay.id, { rot: 0, scale: 1 })}>
              <RotateCcw size={14} /> ریست
            </button>
            <button className="chip danger" onClick={() => deleteOverlay(activeOverlay.id)}>
              <Trash2 size={14} /> حذف
            </button>
          </>
        ) : sel != null && hasPhotos ? (
          <>
            <button className="chip" onClick={() => pick(sel, false)}>
              <ImagePlus size={14} /> تعویض
            </button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => setSwapFrom(sel)}>
              <ArrowLeftRight size={14} /> جابه‌جایی
            </button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => rotateCell(sel)}>
              <RotateCw size={14} /> چرخش
            </button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => flipCell(sel, 'x')}>
              <FlipHorizontal2 size={14} /> افقی
            </button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => flipCell(sel, 'y')}>
              <FlipVertical2 size={14} /> عمودی
            </button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => resetCell(sel)}>
              <RotateCcw size={14} /> ریست
            </button>
            <button className="chip danger" disabled={!doc.cells[sel]?.photoId} onClick={() => clearCell(sel)}>
              <Trash2 size={14} /> خالی
            </button>
          </>
        ) : (
          <span className="hint">
            {hasPhotos ? 'خط وسط رو بکش برای تغییر سایز • روی عکس بزن برای ابزار' : ''}
          </span>
        )}
      </div>

      {/* Bottom Tool Panel */}
      <section className="panel">
        {tab === 'photos' && (
          <div className="tray">
            <button className="tray-add" onClick={() => pick(null)} aria-label="افزودن عکس">
              {loading ? <span className="mini-spin" /> : <Plus size={26} />}
            </button>
            {doc.photos.map((p) => (
              <div
                key={p.id}
                className={`thumb${usedIds.has(p.id) ? ' used' : ''}`}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/colazh-photo', p.id)}
                onClick={() => onTrayTap(p.id)}
              >
                <img src={p.url} alt="" draggable={false} />
                {usedIds.has(p.id) && <span className="used-badge"><Check size={11} strokeWidth={3} /></span>}
                <button className="x" onClick={(e) => { e.stopPropagation(); removePhoto(p.id) }} aria-label="حذف عکس">
                  <X size={12} strokeWidth={2.8} />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'layout' && (
          <div className="layout-panel">
            <div className="counts">
              {Object.keys(LAYOUTS_BY_COUNT).map(Number).map((n) => (
                <button key={n} className={`count${countView === n ? ' on' : ''}`} onClick={() => setCountView(n)}>
                  {fa(n)}
                </button>
              ))}
              <button className="count icon-pill" title="بُر زدن عکس‌ها" onClick={shuffle}>
                <Shuffle size={14} />
              </button>
              <button className="count icon-pill" title="ریست اندازه خونه‌ها" onClick={resetGridProportions}>
                <RotateCcw size={14} />
              </button>
            </div>
            <div className="layouts">
              {LAYOUTS_BY_COUNT[countView].map((L) => (
                <button key={L.id} className={`lthumb${L.id === doc.layoutId ? ' on' : ''}`} onClick={() => chooseLayout(L)}>
                  <svg viewBox={`0 0 ${ratio.w * 10} ${ratio.h * 10}`} style={{ aspectRatio: `${ratio.w}/${ratio.h}` }}>
                    {L.cells.map((c, i) => {
                      const b = cellBox(c, ratio.w * 10, ratio.h * 10, 42)
                      return <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={1.3} />
                    })}
                  </svg>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'ratio' && (
          <div className="ratios">
            {RATIOS.map((R) => {
              const k = 28 / Math.max(R.w, R.h)
              return (
                <button key={R.id} className={`ratio${R.id === ratioId ? ' on' : ''}`} onClick={() => chooseRatio(R.id)}>
                  <span className="rbox" style={{ width: R.w * k, height: R.h * k }} />
                  <b>{R.label}</b>
                  <small>{R.id}</small>
                </button>
              )
            })}
          </div>
        )}

        {tab === 'filter' && (
          <div className="filter-panel">
            <div className="panel-subhead">
              <span className="sub-label">{sel != null ? `فیلتر خونه ${fa(sel + 1)}` : 'فیلتر همه عکس‌ها'}</span>
              {sel != null && (
                <button className="mini-btn" onClick={() => applyFilter(currentFilter, true)}>
                  اعمال به همه
                </button>
              )}
            </div>
            <div className="filters">
              {FILTERS.map((F) => (
                <button
                  key={F.id}
                  className={`fcard${currentFilter === F.id ? ' on' : ''}`}
                  onClick={() => applyFilter(F.id, sel == null)}
                >
                  <div className="fthumb">
                    {previewPhoto ? (
                      <img src={previewPhoto.url} alt="" style={{ filter: F.css === 'none' ? undefined : F.css }} />
                    ) : (
                      <div className="fplaceholder" style={{ filter: F.css === 'none' ? undefined : F.css }} />
                    )}
                  </div>
                  <span>{F.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'style' && (
          <div className="styles">
            <label className="slider">
              <span>فاصله</span>
              <input type="range" min={0} max={60} value={gap} onChange={(e) => setGap(+e.target.value)} />
              <em>{fa(gap)}</em>
            </label>
            <label className="slider">
              <span>گردی گوشه</span>
              <input type="range" min={0} max={120} value={radius} onChange={(e) => setRadius(+e.target.value)} />
              <em>{fa(radius)}</em>
            </label>
            <div className="colors">
              <span>پس‌زمینه</span>
              {BG_COLORS.map((c) => (
                <button key={c} className={`sw${bg === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setBg(c)} />
              ))}
              <label className="sw custom" style={{ background: BG_COLORS.includes(bg) ? undefined : bg }}>
                <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
              </label>
            </div>
          </div>
        )}

        {tab === 'decorate' && (
          <div className="decorate-panel">
            <div className="seg-row">
              <div className="seg">
                <button className={decorateMode === 'text' ? 'on' : ''} onClick={() => setDecorateMode('text')}>
                  <Type size={13} /> متن
                </button>
                <button className={decorateMode === 'sticker' ? 'on' : ''} onClick={() => setDecorateMode('sticker')}>
                  <Smile size={13} /> استیکر
                </button>
              </div>
              {decorateMode === 'text' && (
                <button className="mini-btn primary-pill" onClick={() => setNewTextModal(true)}>
                  <Plus size={14} /> متن جدید
                </button>
              )}
              {decorateMode === 'sticker' && (
                <div className="pack-tabs">
                  {STICKER_PACKS.map((pk, idx) => (
                    <button key={pk.label} className={`pack-tab${stickerPack === idx ? ' on' : ''}`} onClick={() => setStickerPack(idx)}>
                      {pk.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {decorateMode === 'text' ? (
              activeOverlay?.kind === 'text' ? (
                <div className="text-controls">
                  <div className="colors">
                    <span>رنگ</span>
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        className={`sw sm${activeOverlay.color === c ? ' on' : ''}`}
                        style={{ background: c }}
                        onClick={() => updateOverlay(activeOverlay.id, { color: c })}
                      />
                    ))}
                  </div>
                  <div className="bg-pills">
                    <span>کادر</span>
                    {TEXT_BGS.map((b) => (
                      <button
                        key={b.id}
                        className={`mini-chip${(activeOverlay.bg ?? 'transparent') === b.val ? ' on' : ''}`}
                        onClick={() => updateOverlay(activeOverlay.id, { bg: b.val })}
                      >
                        {b.label}
                      </button>
                    ))}
                    <button
                      className={`mini-chip${activeOverlay.bold ? ' on' : ''}`}
                      onClick={() => updateOverlay(activeOverlay.id, { bold: !activeOverlay.bold })}
                    >
                      ضخیم
                    </button>
                  </div>
                </div>
              ) : (
                <div className="decorate-empty">
                  <p>برای اضافه کردن عنوان یا کپشن روی کلاژ، دکمه‌ی «متن جدید» رو بزن.</p>
                </div>
              )
            ) : (
              <div className="stickers-row">
                {STICKER_PACKS[stickerPack].items.map((em) => (
                  <button key={em} className="sticker-btn" onClick={() => addSticker(em)}>
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bottom Tab Bar */}
      <nav className="tabs">
        {([
          ['photos', 'عکس‌ها', Images],
          ['layout', 'چیدمان', LayoutGrid],
          ['ratio', 'نسبت', RectangleHorizontal],
          ['filter', 'فیلتر', Sparkles],
          ['style', 'استایل', SlidersHorizontal],
          ['decorate', 'متن', Type],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <Icon size={19} strokeWidth={tab === id ? 2.3 : 1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />

      {/* Text Editor Modal */}
      {(newTextModal || editingOverlay) && (
        <TextModal
          initial={editingOverlay}
          onClose={() => { setNewTextModal(false); setEditingTextId(null) }}
          onSave={(content, color, bgCol, bold) => {
            if (editingOverlay) {
              if (!content.trim()) deleteOverlay(editingOverlay.id)
              else updateOverlay(editingOverlay.id, { content: content.trim(), color, bg: bgCol, bold })
              setEditingTextId(null)
            } else {
              addText(content, color, bgCol, bold)
            }
          }}
        />
      )}

      {/* Export Modal */}
      {exportOpen && (
        <ExportModal
          onClose={() => setExportOpen(false)}
          make={(width, type) =>
            renderCollage({
              width,
              height: width / r,
              rects: doc.rects,
              cells: doc.cells,
              photos: doc.photos,
              overlays: doc.overlays,
              gap,
              radius,
              bg,
              type,
            })
          }
          ratio={r}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function TextModal({
  initial, onClose, onSave,
}: {
  initial: OverlayItem | null
  onClose: () => void
  onSave: (content: string, color: string, bg: string, bold: boolean) => void
}) {
  const [text, setText] = useState(initial?.content ?? '')
  const [color, setColor] = useState(initial?.color ?? '#ffffff')
  const [bgCol, setBgCol] = useState(initial?.bg ?? 'rgba(15, 15, 20, 0.78)')
  const [bold, setBold] = useState(initial?.bold ?? true)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet text-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <b>{initial ? 'ویرایش متن' : 'افزودن متن'}</b>
          <button className="icon-btn" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </div>

        <textarea
          ref={inputRef}
          className="text-input"
          rows={2}
          placeholder="متن خود را بنویسید…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{
            color,
            background: bgCol === 'transparent' ? 'var(--bg)' : bgCol,
            fontWeight: bold ? 800 : 600,
          }}
        />

        <div className="modal-row">
          <span>رنگ متن</span>
          <div className="swatch-list">
            {TEXT_COLORS.map((c) => (
              <button key={c} className={`sw sm${color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>

        <div className="modal-row">
          <span>کادر</span>
          <div className="swatch-list">
            {TEXT_BGS.map((b) => (
              <button key={b.id} className={`mini-chip${bgCol === b.val ? ' on' : ''}`} onClick={() => setBgCol(b.val)}>
                {b.label}
              </button>
            ))}
            <button className={`mini-chip${bold ? ' on' : ''}`} onClick={() => setBold((v) => !v)}>ضخیم</button>
          </div>
        </div>

        {savedMsg && <div className="saved-note">{savedMsg}</div>}
        <div className="actions">
          <button
            className="btn primary big"
            disabled={!text.trim()}
            onClick={() => onSave(text, color, bgCol, bold)}
          >
            {initial ? 'ذخیره تغییرات' : 'افزودن روی کلاژ'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ExportModal({
  onClose, make, ratio,
}: {
  onClose: () => void
  make: (w: number, type: 'image/jpeg' | 'image/png') => Promise<Blob>
  ratio: number
}) {
  const [q, setQ] = useState(2160)
  const [fmt, setFmt] = useState<'image/jpeg' | 'image/png'>('image/jpeg')
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    let u = ''
    setBusy(true)
    make(q, fmt).then((b) => {
      if (!alive) return
      u = URL.createObjectURL(b)
      setBlob(b); setUrl(u); setBusy(false)
    }).catch(() => alive && setBusy(false))
    return () => { alive = false; if (u) URL.revokeObjectURL(u) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, fmt])

  const isNative = Capacitor.isNativePlatform()
  const ext = fmt === 'image/png' ? 'png' : 'jpg'
  const name = `colazh-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`
  const file = blob ? new File([blob], name, { type: fmt }) : null
  const canShare = isNative || (!!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }))
  const [savedMsg, setSavedMsg] = useState('')

  const blobToBase64 = (b: Blob) =>
    new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result).split(',')[1] ?? '')
      fr.onerror = rej
      fr.readAsDataURL(b)
    })

  const download = async () => {
    if (!blob) return
    if (isNative) {
      try {
        const data = await blobToBase64(blob)
        await Filesystem.writeFile({
          path: `Colazh/${name}`,
          data,
          directory: Directory.Documents,
          recursive: true,
        })
        setSavedMsg('در پوشه Documents/Colazh ذخیره شد ✓')
      } catch {
        // Fallback: open native share sheet so user can save directly
        await share()
      }
      return
    }
    const a = document.createElement('a')
    a.href = url; a.download = name
    document.body.appendChild(a); a.click(); a.remove()
  }

  const share = async () => {
    if (!blob) return
    if (isNative) {
      try {
        const data = await blobToBase64(blob)
        const res = await Filesystem.writeFile({
          path: name,
          data,
          directory: Directory.Cache,
        })
        await Share.share({ title: 'Colazh', files: [res.uri] })
      } catch { /* cancelled */ }
      return
    }
    try { await navigator.share({ files: [file!], title: 'Colazh' }) } catch { /* cancelled */ }
  }

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <b>خروجی کلاژ</b>
          <div className="fmt-seg">
            <button className={fmt === 'image/jpeg' ? 'on' : ''} onClick={() => setFmt('image/jpeg')}>JPG</button>
            <button className={fmt === 'image/png' ? 'on' : ''} onClick={() => setFmt('image/png')}>PNG</button>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </div>
        <div className="preview">
          {busy ? <div className="spinner" /> : url && <img src={url} alt="collage" />}
        </div>
        <div className="qualities">
          {QUALITIES.map((Q) => (
            <button key={Q.w} className={`chip${q === Q.w ? ' on' : ''}`} onClick={() => setQ(Q.w)}>
              {Q.label} <small>{fa(Q.w)}×{fa(Math.round(Q.w / ratio))}</small>
            </button>
          ))}
        </div>
        {savedMsg && <div className="saved-note">{savedMsg}</div>}
        <div className="actions">
          <button className="btn primary big" disabled={busy || !url} onClick={download}>
            <Download size={18} /> دانلود عکس
          </button>
          {canShare && (
            <button className="btn big" disabled={busy} onClick={share}>
              <Share2 size={18} /> اشتراک‌گذاری
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
