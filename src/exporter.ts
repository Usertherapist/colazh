import { cellBox, clampT, radiusPx, type CellState, type Layout, type Photo } from './model'

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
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
  width: number; height: number; layout: Layout; cells: CellState[]; photos: Photo[]
  gap: number; radius: number; bg: string; type?: 'image/jpeg' | 'image/png'
}

export async function renderCollage(o: RenderOpts): Promise<Blob> {
  const W = Math.round(o.width), H = Math.round(o.height)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = o.bg
  ctx.fillRect(0, 0, W, H)

  for (let i = 0; i < o.layout.cells.length; i++) {
    const st = o.cells[i]
    const photo = st?.photoId ? o.photos.find((p) => p.id === st.photoId) : undefined
    if (!photo) continue
    const b = cellBox(o.layout.cells[i], W, H, o.gap)
    const r = radiusPx(o.radius, W, H, b.w, b.h)
    const img = await getImg(photo.url)
    const v = clampT(st, b.w, b.h, photo.w, photo.h)
    const cover = Math.max(b.w / photo.w, b.h / photo.h)
    const dw = photo.w * cover * v.s, dh = photo.h * cover * v.s
    const dx = b.x + b.w / 2 + v.tx * b.w - dw / 2
    const dy = b.y + b.h / 2 + v.ty * b.h - dh / 2
    ctx.save()
    roundRect(ctx, b.x, b.y, b.w, b.h, r)
    ctx.clip()
    ctx.drawImage(img, dx, dy, dw, dh)
    ctx.restore()
  }

  const type = o.type ?? 'image/jpeg'
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('export failed'))), type, 0.95))
}
