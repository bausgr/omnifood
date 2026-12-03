// Pictures uploaded on a host without a persistent disk (Vercel) live in Vercel Blob and are stored
// as their full https URL. Pictures that ship with the site (and uploads in local development) are
// stored as a path relative to public/. This file recognises the first kind.
//
// Only a public Blob URL of this exact shape counts: https, a `*.public.blob.vercel-storage.com`
// host, a plain path starting with `img/` (letters, digits, _ - . /), no query, no fragment.
const BLOB_IMAGE_URL = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/((?!.*\.\.)(?!.*\/\/)img\/[A-Za-z0-9_\-./]+)$/;

// The `img/...` path inside the store for a valid Blob image URL, or null.
export function blobImagePath(value) {
  if (typeof value !== 'string') return null;
  return BLOB_IMAGE_URL.exec(value)?.[1] ?? null;
}
