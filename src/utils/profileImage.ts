/**
 * Resizes and compresses a user profile picture into a compact JPEG data URL
 * so it uploads reliably on slow Nigerian mobile networks and fits safely inside Firestore.
 */
export async function compressProfileImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP photo.');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Photo must be 6 MB or smaller.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not process selected photo.'));
    el.src = dataUrl;
  });

  const MAX_DIM = 240;
  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - side) / 2);
  const sy = Math.max(0, (img.height - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = MAX_DIM;
  canvas.height = MAX_DIM;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported on this browser.');
  }
  ctx.drawImage(img, sx, sy, side, side, 0, 0, MAX_DIM, MAX_DIM);

  let compressed = canvas.toDataURL('image/jpeg', 0.78);
  if (compressed.length > 130000) {
    compressed = canvas.toDataURL('image/jpeg', 0.55);
  }
  if (compressed.length > 145000) {
    throw new Error('Please choose a smaller photo.');
  }
  return compressed;
}

export function getInitials(name: string): string {
  const parts = String(name || 'Student')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
