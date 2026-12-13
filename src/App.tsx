import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Cell from './Cell'
import { renderCollage } from './exporter'
import { loadPhotos } from './images'
import {
  cellBox, emptyCell, getLayout, LAYOUTS_BY_COUNT, MAX_CELLS, radiusPx, RATIOS,
  type CellState, type Layout, type Photo, type Transform,
} from './model'

interface Doc { photos: Photo[]; layoutId: string; cells: CellState[] }
type Tab = 'photos' | 'layout' | 'ratio' | 'style'

const fa = (n: number) => n.toLocaleString('fa-IR')
const COLORS = ['#ffffff', '#000000', '#f4ede4', '#1f1f27', '#ff5c8a', '#ffb84d', '#6c8cff', '#3ecf8e', '#c9b6ff']
const QUALITIES = [{ w: 1080, label: 'استاندارد' }, { w: 1620, label: 'بالا' }, { w: 2160, label: 'فوق‌العاده' }]

function fill(d: Doc): Doc {
  const used = new Set(d.cells.map((c) => c.photoId).filter(Boolean))
  const unused = d.photos.filter((p) => !used.has(p.id))
  return { ...d, cells: d.cells.map((c) => (c.photoId || !unused.length ? c : { ...emptyCell(), photoId: unused.shift()!.id })) }
}
function withLayout(d: Doc, layoutId: string): Doc {
  const L = getLayout(layoutId)
  return fill({ ...d, layoutId, cells: L.cells.map((_, i) => ({ ...emptyCell(), photoId: d.cells[i]?.photoId ?? null })) })
}

export default function App() {
  const [doc, setDoc] = useState<Doc>(() => ({ photos: [], layoutId: LAYOUTS_BY_COUNT[4][0].id, cells: LAYOUTS_BY_COUNT[4][0].cells.map(emptyCell) }))
  const [ratioId, setRatioId] = useState('4:5')
  const [gap, setGap] = useState(12)
  const [radius, setRadius] = useState(0)
  const [bg, setBg] = useState('#ffffff')
  const [tab, setTab] = useState<Tab>('layout')
  const [countView, setCountView] = useState(4)
  const [selected, setSelected] = useState<number | null>(null)
  const [swapFrom, setSwapFrom] = useState<number | null>(null)
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)
  const targetRef = useRef<number | null>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState({ w: 320, h: 400 })

  const layout = getLayout(doc.layoutId)
  const ratio = RATIOS.find((r) => r.id === ratioId)!
  const photoMap = useMemo(() => new Map(doc.photos.map((p) => [p.id, p])), [doc.photos])
  const usedIds = useMemo(() => new Set(doc.cells.map((c) => c.photoId)), [doc.cells])

  useLayoutEffect(() => {
    const el = areaRef.current!
    const ro = new ResizeObserver(([e]) => setArea({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const r = ratio.w / ratio.h
  const sw = Math.max(50, Math.floor(Math.min(area.w, area.h * r)))
  const sh = Math.max(50, Math.floor(sw / r))

  const flash = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(''), 2200) }, [])

  // ---------- photos ----------
  const addFiles = useCallback(async (files: FileList | File[]) => {
    setLoading(true)
    const loaded = await loadPhotos(files)
    setLoading(false)
    if (!loaded.length) { flash('فایل تصویری معتبری پیدا نشد'); return }
    const target = targetRef.current
    targetRef.current = null
    setDoc((d) => {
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
  }, [flash])

  const pick = (target: number | null = null, multiple = true) => {
    targetRef.current = target
    const el = fileRef.current!
    el.multiple = multiple
    el.value = ''
    el.click()
  }

  // desktop drag & drop of files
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
    setDoc((d) => ({ ...d, photos: d.photos.filter((x) => x.id !== id), cells: d.cells.map((c) => (c.photoId === id ? emptyCell() : c)) }))
  }

  const assign = (cellIdx: number, photoId: string) => {
    setDoc((d) => {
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

  // ---------- cells ----------
  const onTap = (i: number) => {
    if (swapFrom != null) {
      if (swapFrom !== i) {
        setDoc((d) => {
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
  const onChange = useCallback((i: number, t: Transform) => {
    setDoc((d) => {
      const cells = [...d.cells]
      cells[i] = { ...cells[i], ...t }
      return { ...d, cells }
    })
  }, [])
  const resetCell = (i: number) => onChange(i, { s: 1, tx: 0, ty: 0 })
  const clearCell = (i: number) => setDoc((d) => { const cells = [...d.cells]; cells[i] = emptyCell(); return { ...d, cells } })

  const chooseLayout = (L: Layout) => {
    setDoc((d) => withLayout(d, L.id))
    setSelected(null); setSwapFrom(null)
  }
  const chooseRatio = (id: string) => {
    setRatioId(id)
    setDoc((d) => ({ ...d, cells: d.cells.map((c) => ({ ...c, s: 1, tx: 0, ty: 0 })) }))
  }
  const shuffle = () => {
    setDoc((d) => {
      const ids = d.cells.map((c) => c.photoId)
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]] }
      return { ...d, cells: ids.map((photoId) => ({ ...emptyCell(), photoId })) }
    })
  }

  const hasPhotos = doc.photos.length > 0
  const sel = selected != null && selected < doc.cells.length ? selected : null

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><img src="/icon.svg" alt="" /> <span>Colazh</span></div>
        <button className="btn primary" disabled={!hasPhotos} onClick={() => { setSelected(null); setExportOpen(true) }}>
          ذخیره ↓
        </button>
      </header>

      <main className="stage-area" ref={areaRef} onPointerDown={(e) => { if (e.target === e.currentTarget) { setSelected(null); setSwapFrom(null) } }}>
        {!hasPhotos ? (
          <div className="hero">
            <div className="hero-art">
              <span style={{ background: '#ff5c8a' }} /><span style={{ background: '#ffb84d' }} /><span style={{ background: '#6c8cff' }} />
            </div>
            <h1>کلاژ خودتو بساز</h1>
            <p>چندتا عکس انتخاب کن، کادر و چیدمان رو بچین، عکس‌ها رو جابه‌جا و زوم کن و خروجی باکیفیت بگیر.</p>
            <button className="btn primary big" onClick={() => pick(null)}>{loading ? 'در حال بارگذاری…' : '+ انتخاب عکس‌ها'}</button>
          </div>
        ) : (
          <div className="stage" style={{ width: sw, height: sh, background: bg }}>
            {layout.cells.map((rect, i) => {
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
                  onTap={onTap}
                  onChange={onChange}
                  onDropPhoto={assign}
                />
              )
            })}
          </div>
        )}
      </main>

      <div className={`cellbar${sel != null && hasPhotos ? ' show' : ''}`}>
        {swapFrom != null ? (
          <><span className="hint">خونه‌ی مقصد رو لمس کن</span><button className="chip" onClick={() => setSwapFrom(null)}>لغو</button></>
        ) : sel != null ? (
          <>
            <button className="chip" onClick={() => pick(sel, false)}>🖼 تعویض</button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => setSwapFrom(sel)}>⇄ جابه‌جایی</button>
            <button className="chip" disabled={!doc.cells[sel]?.photoId} onClick={() => resetCell(sel)}>⤢ اندازه اولیه</button>
            <button className="chip danger" disabled={!doc.cells[sel]?.photoId} onClick={() => clearCell(sel)}>✕ خالی</button>
          </>
        ) : (
          <span className="hint">{hasPhotos ? 'برای جابه‌جایی بکش، با دو انگشت زوم کن • برای ابزار، روی عکس بزن' : ''}</span>
        )}
      </div>

      <section className="panel">
        {tab === 'photos' && (
          <div className="tray">
            <button className="tray-add" onClick={() => pick(null)}>{loading ? '…' : '+'}</button>
            {doc.photos.map((p) => (
              <div
                key={p.id}
                className={`thumb${usedIds.has(p.id) ? ' used' : ''}`}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/colazh-photo', p.id)}
                onClick={() => onTrayTap(p.id)}
              >
                <img src={p.url} alt="" draggable={false} />
                <button className="x" onClick={(e) => { e.stopPropagation(); removePhoto(p.id) }}>×</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'layout' && (
          <div className="layout-panel">
            <div className="counts">
              {Object.keys(LAYOUTS_BY_COUNT).map(Number).map((n) => (
                <button key={n} className={`count${countView === n ? ' on' : ''}`} onClick={() => setCountView(n)}>{fa(n)}</button>
              ))}
              <button className="count shuffle" title="بُر زدن" onClick={shuffle}>🔀</button>
            </div>
            <div className="layouts">
              {LAYOUTS_BY_COUNT[countView].map((L) => (
                <button key={L.id} className={`lthumb${L.id === doc.layoutId ? ' on' : ''}`} onClick={() => chooseLayout(L)}>
                  <svg viewBox={`0 0 ${ratio.w * 10} ${ratio.h * 10}`} style={{ aspectRatio: `${ratio.w}/${ratio.h}` }}>
                    {L.cells.map((c, i) => {
                      const b = cellBox(c, ratio.w * 10, ratio.h * 10, 40)
                      return <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={1.2} />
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
              const k = 30 / Math.max(R.w, R.h)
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
              {COLORS.map((c) => (
                <button key={c} className={`sw${bg === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setBg(c)} />
              ))}
              <label className="sw custom" style={{ background: COLORS.includes(bg) ? undefined : bg }}>
                <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
              </label>
            </div>
          </div>
        )}
      </section>

      <nav className="tabs">
        {([['photos', 'عکس‌ها', '🖼'], ['layout', 'چیدمان', '▦'], ['ratio', 'نسبت', '▭'], ['style', 'استایل', '◐']] as const).map(([id, label, ic]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <i>{ic}</i><span>{label}</span>
          </button>
        ))}
      </nav>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />

      {exportOpen && (
        <ExportModal
          onClose={() => setExportOpen(false)}
          make={(width) => renderCollage({ width, height: width / r, layout, cells: doc.cells, photos: doc.photos, gap, radius, bg })}
          ratio={r}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function ExportModal({ onClose, make, ratio }: { onClose: () => void; make: (w: number) => Promise<Blob>; ratio: number }) {
  const [q, setQ] = useState(2160)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    let u = ''
    setBusy(true)
    make(q).then((b) => {
      if (!alive) return
      u = URL.createObjectURL(b)
      setBlob(b); setUrl(u); setBusy(false)
    }).catch(() => alive && setBusy(false))
    return () => { alive = false; if (u) URL.revokeObjectURL(u) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const name = `colazh-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`
  const file = blob ? new File([blob], name, { type: 'image/jpeg' }) : null
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })

  const download = () => {
    const a = document.createElement('a')
    a.href = url; a.download = name
    document.body.appendChild(a); a.click(); a.remove()
  }
  const share = async () => { try { await navigator.share({ files: [file!], title: 'Colazh' }) } catch { /* cancelled */ } }

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <b>خروجی کلاژ</b>
          <button className="icon" onClick={onClose}>✕</button>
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
        <div className="actions">
          <button className="btn primary big" disabled={busy || !url} onClick={download}>دانلود عکس</button>
          {canShare && <button className="btn big" disabled={busy} onClick={share}>اشتراک‌گذاری</button>}
        </div>
      </div>
    </div>
  )
}
