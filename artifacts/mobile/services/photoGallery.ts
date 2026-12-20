/** Photo identity is independent of RTL offsets, cover flags, files and screen size. */
export function photoIndex(
  photos: readonly { id: string }[],
  id: string | null,
): number {
  return photos.findIndex((photo) => photo.id === id);
}
/** The pager uses an explicit physical LTR layout, regardless of app language. */
export function photoPageIndex(
  offset: number,
  width: number,
  count: number,
): number {
  if (!Number.isFinite(offset) || width <= 0 || count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(Math.abs(offset) / width)));
}
export function adjacentPhotoId(
  photos: readonly { id: string }[],
  id: string,
  step: -1 | 1,
): string | null {
  const index = photoIndex(photos, id);
  return index < 0 ? null : (photos[index + step]?.id ?? null);
}
