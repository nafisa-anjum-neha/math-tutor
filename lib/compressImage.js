// Shrink photos in the browser before upload: keeps requests fast, cheap, and
// within API limits. Produces a JPEG data URL.

const MAX_DIMENSION = 1280;
const QUALITY = 0.82;

async function loadImage(file) {
  // createImageBitmap handles EXIF orientation correctly in modern browsers.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // fall through to <img> decoding
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode_failed'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

export async function fileToCompressedDataUrl(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error(`"${file?.name || 'file'}" is not an image.`);
  }

  let loaded;
  try {
    loaded = await loadImage(file);
  } catch {
    throw new Error(
      `Could not read "${file.name}". This browser may not support that format (e.g. HEIC) — export it as JPG or PNG first.`
    );
  }

  try {
    const { source, width, height } = loaded;
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // JPEG has no transparency
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
    if (!dataUrl.startsWith('data:image/jpeg;base64,')) {
      throw new Error(`Could not encode "${file.name}".`);
    }
    return dataUrl;
  } finally {
    loaded.close();
  }
}
