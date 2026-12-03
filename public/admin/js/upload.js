// Shared by every form with a picture: the rules the browser checks before sending, and the upload
// itself. The server checks everything again (type from the bytes, size, folder of the section).
import { API, apiFetch } from './auth.js';
import { readError } from './ui.js';

export const ACCEPTED_PICTURES = 'image/jpeg,image/png,image/webp,image/gif';
export const MAX_PICTURE_BYTES = 4 * 1024 * 1024;

// A message when the chosen file cannot be used, else null.
export function pictureProblem(file) {
  if (!ACCEPTED_PICTURES.split(',').includes(file.type)) return 'Choose a JPEG, PNG, WebP or GIF picture.';
  if (file.size > MAX_PICTURE_BYTES) return 'The picture is larger than 4 MB.';
  return null;
}

// Sends one picture to the folder of `section`. Returns { path } or { error }.
export async function uploadPicture(section, file) {
  const res = await apiFetch(`${API}/uploads/${section}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
  if (!res.ok) return { error: (await readError(res)).error };
  return { path: (await res.json()).path };
}

// A stored picture is a path under public/ or (on Vercel) a full Vercel Blob URL.
export const imageSrc = (path) => (path.startsWith('https://') ? path : `/${path}`);
