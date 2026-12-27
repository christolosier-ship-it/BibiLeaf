export async function compressImageFile(file, options = {}) {
  const maxSize = options.maxSize ?? 1024;
  const quality = options.quality ?? 0.78;
  if (!file || !file.type?.startsWith('image/')) throw new Error('Fichier image invalide');
  const dataUrl = await readFileAsDataURL(file);
  const image = await loadImage(dataUrl);
  const ratio = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * ratio));
  const height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.drawImage(image, 0, 0, width, height);
  const type = canvas.toDataURL('image/webp', quality).startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  return canvas.toDataURL(type, quality);
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => resolve(event.target.result);
    reader.onerror = () => reject(new Error('Lecture photo impossible'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Chargement photo impossible'));
    image.src = src;
  });
}
