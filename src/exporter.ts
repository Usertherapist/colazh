import {
  cellBox, clampT, effectiveSize, getFilterCss, radiusPx,
  type CellState, type OverlayItem, type Photo, type Rect,
} from './model'

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

const cache = new Map<string, Promise<HTMLImageElement>>()
function getImg(url: string) {
  let p = cache.get(url)
  if (!p) {
    const img = new Image()
    img.src = url
    p = img.decode().then(() => img)
    cache.set(url, p)
  }
  return p
}

export interface RenderOpts {
  width: number
  height: number
  rects: Rect[]
  cells: CellState[]
  photos: Photo[]
  overlays: OverlayItem[]
  gap: number
  radius: number
  bg: string
  type?: 'image/jpeg' | 'image/png'
}

export async function renderCollage(o: RenderOpts): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready

  const W = Math.round(o.width), H = Math.round(o.height)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = o.bg
  ctx.fillRect(0, 0, W, H)

  // 1. Draw cells
  for (let i = 0; i < o.rects.length; i++) {
    const st = o.cells[i]
    const photo = st?.photoId ? o.photos.find((p) => p.id === st.photoId) : undefined
    if (!photo) continue
    const b = cellBox(o.rects[i], W, H, o.gap)
    const r = radiusPx(o.radius, W, H, b.w, b.h)
    const img = await getImg(photo.url)
    const rot = st.rot ?? 0
    const v = clampT(st, b.w, b.h, photo.w, photo.h, rot)
    const { ew, eh } = effectiveSize(photo.w, photo.h, rot)
    const cover = Math.max(b.w / ew, b.h / eh)
    const dw = photo.w * cover
    const dh = photo.h * cover

    ctx.save()
    roundRect(ctx, b.x, b.y, b.w, b.h, r)
    ctx.clip()

    const filterCss = getFilterCss(st.filter)
    if (filterCss !== 'none') ctx.filter = filterCss

    ctx.translate(b.x + b.w / 2 + v.tx * b.w, b.y + b.h / 2 + v.ty * b.h)
    ctx.scale(v.s * (st.flipX ? -1 : 1), v.s * (st.flipY ? -1 : 1))
    ctx.rotate((rot * Math.PI) / 180)
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
    ctx.restore()
  }

  // 2. Draw text & sticker overlays
  const minSide = Math.min(W, H)
  for (const item of o.overlays) {
    ctx.save()
    ctx.translate(item.x * W, item.y * H)
    ctx.rotate((item.rot * Math.PI) / 180)
    ctx.scale(item.scale, item.scale)

    if (item.kind === 'sticker') {
      const size = minSide * 0.14
      ctx.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(item.content, 0, size * 0.04)
    } else {
      const size = minSide * 0.068
      const weight = item.bold ? 800 : 600
      ctx.font = `${weight} ${size}px Vazirmatn, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.direction = 'rtl'

      const lines = item.content.split('\n').filter((l) => l.length > 0)
      if (!lines.length) { ctx.restore(); continue }
      const lineH = size * 1.35
      const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width))
      const totalH = lines.length * lineH
      const hasBg = item.bg && item.bg !== 'transparent'

      if (hasBg) {
        const padX = size * 0.45
        const padY = size * 0.22
        ctx.fillStyle = item.bg!
        roundRect(ctx, -maxW / 2 - padX, -totalH / 2 - padY, maxW + padX * 2, totalH + padY * 2, size * 0.32)
        ctx.fill()
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.55)'
        ctx.shadowBlur = size * 0.22
        ctx.shadowOffsetY = size * 0.05
      }

      ctx.fillStyle = item.color ?? '#ffffff'
      lines.forEach((line, idx) => {
        const ly = -totalH / 2 + lineH * (idx + 0.5)
        ctx.fillText(line, 0, ly)
      })
    }

    ctx.restore()
  }

  const type = o.type ?? 'image/jpeg'
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('export failed'))), type, type === 'image/jpeg' ? 0.95 : undefined),
  )
}
