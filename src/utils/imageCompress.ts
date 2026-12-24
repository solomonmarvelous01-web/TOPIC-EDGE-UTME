/**
 * Compresses an uploaded question image or diagram in the browser into a compact
 * JPEG data URL so it saves cleanly inside Firestore (< 1 MB document limit),
 * survives deployments, and renders 100% offline in the installed app.
 */
export async function compressQuestionImage(
  file: File,
  maxWidth = 900,
  quality = 0.82
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image must be 10 MB or smaller.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that image file.'));
    reader.readAsDataURL(file);
  });

  // If the image is already small (< 180 KB), keep original (preserves sharp PNG diagrams/transparency)
  if (rawDataUrl.length < 240_000) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        // White background ensures transparent PNG diagrams remain legible on every screen
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => reject(new Error('Could not process that image file.'));
    img.src = rawDataUrl;
  });
}

export function isValidQuestionImageUrl(url?: string | null): boolean {
  const s = String(url ?? '').trim();
  if (!s) return false;
  return (
    /^https?:\/\//i.test(s) ||
    /^\/api\//i.test(s) ||
    /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)
  );
}
