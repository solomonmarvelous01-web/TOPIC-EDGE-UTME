/**
 * Client-side image optimization for uploads sent to Supabase Storage.
 * Keeps scientific diagrams, formulas, and handwritten notes sharp while
 * shrinking oversized camera photos (e.g. 3–12 MB) into compact WebP/JPEG blobs.
 */

export interface ImageOptimizeOptions {
  /** Maximum width or height in pixels. Default 1400px keeps diagrams crisp. */
  maxDimension?: number;
  /** Target quality for lossy encoding (0–1). Default 0.82. */
  quality?: number;
  /** Skip re-encoding files already below this size (bytes). Default 180 KB. */
  skipBelowBytes?: number;
}

export async function optimizeImageForUpload(
  file: File,
  options: ImageOptimizeOptions = {}
): Promise<{ blob: Blob; fileName: string; contentType: string; compressed: boolean }> {
  const maxDimension = options.maxDimension ?? 1400;
  const quality = options.quality ?? 0.82;
  const skipBelowBytes = options.skipBelowBytes ?? 180_000;

  const origType = (file.type || '').toLowerCase();
  const passthrough = {
    blob: file,
    fileName: file.name,
    contentType: file.type || 'application/octet-stream',
    compressed: false,
  };

  // Never alter non-images, animated GIFs, vector SVGs, or already small files.
  if (
    !origType.startsWith('image/') ||
    origType === 'image/gif' ||
    origType === 'image/svg+xml' ||
    file.size <= skipBelowBytes
  ) {
    return passthrough;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return passthrough;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image decode failed'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return passthrough;

    const scale = Math.min(1, maxDimension / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return passthrough;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for best clarity-per-byte; fall back to JPEG for older browsers.
    const preferType = 'image/webp';
    const encoded = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => {
          if (b && b.type === preferType) {
            resolve(b);
            return;
          }
          // For PNG diagrams with sharp text/lines, avoid destructive JPEG only if smaller
          const fallbackType = origType === 'image/png' ? 'image/png' : 'image/jpeg';
          canvas.toBlob((fb) => resolve(fb), fallbackType, quality);
        },
        preferType,
        quality
      );
    });

    if (!encoded || encoded.size >= file.size) {
      return passthrough;
    }

    const ext =
      encoded.type === 'image/webp'
        ? 'webp'
        : encoded.type === 'image/png'
          ? 'png'
          : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return {
      blob: encoded,
      fileName: `${baseName}.${ext}`,
      contentType: encoded.type || 'image/webp',
      compressed: true,
    };
  } catch {
    return passthrough;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
