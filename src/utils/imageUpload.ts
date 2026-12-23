// The backend stores JPG, PNG, WEBP and GIF. Photos saved from supplier pages
// are often AVIF (and iPhone ones HEIC): when the browser can open one, send it
// as JPG instead of refusing it.
const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_SIDE = 2400;

export const UNREADABLE_IMAGE =
  'Este navegador no puede abrir ese tipo de foto. Ábrela, hazle una captura de pantalla y sube la captura.';

export const toUploadableImage = async (file: File): Promise<File> => {
  if (ACCEPTED.has(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // JPG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('toBlob');
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    throw new Error(UNREADABLE_IMAGE);
  }
};
