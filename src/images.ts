import { uid, type Photo } from './model'

const MAX_SIDE = 3000

/** Decode a file (EXIF orientation respected by the browser) and downscale huge photos for smooth editing. */
export async function loadPhoto(file: File): Promise<Photo> {
  const src = URL.createObjectURL(file)
  const img = new Image()
  img.src = src
  await img.decode()
  let w = img.naturalWidth, h = img.naturalHeight
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
  if (scale >= 1) return { id: uid(), url: src, w, h }

  w = Math.round(w * scale); h = Math.round(h * scale)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.93))
  if (!blob) return { id: uid(), url: src, w: img.naturalWidth, h: img.naturalHeight }
  URL.revokeObjectURL(src)
  return { id: uid(), url: URL.createObjectURL(blob), w, h }
}

export async function loadPhotos(files: FileList | File[]): Promise<Photo[]> {
  const list = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name))
  const res = await Promise.allSettled(list.map(loadPhoto))
  return res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
}
