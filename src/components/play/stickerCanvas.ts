import { stickerSvg, type StickerName } from "../stickers";

const cache = new Map<StickerName, HTMLImageElement>();

/** Draw a sticker centred on (x, y), `size` px wide. Loads lazily; skips the frames before it is ready. */
export function drawSticker(ctx: CanvasRenderingContext2D, name: StickerName, x: number, y: number, size: number) {
  let img = cache.get(name);
  if (!img) {
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stickerSvg(name))}`;
    cache.set(name, img);
  }
  if (!img.complete || img.naturalWidth === 0) return;
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}
