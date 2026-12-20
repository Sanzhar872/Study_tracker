const MAX_DIM = 1600;
const MAX_BASE64_LEN = 3_800_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Не удалось прочитать изображение"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Не удалось декодировать изображение"));
    img.src = src;
  });
}

/**
 * Compresses large screenshots smoothly on a canvas so code/text stays sharp
 * while fitting comfortably inside the API payload limit.
 */
export async function prepareScreenshotDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Выберите изображение (PNG, JPEG, WebP или GIF)");
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  // Keep small PNG/GIF screenshots untouched to preserve crisp pixel edges
  if (rawDataUrl.length < 700_000 && (file.type === "image/png" || file.type === "image/gif")) {
    return rawDataUrl;
  }

  const img = await loadImage(rawDataUrl);
  let width = img.naturalWidth;
  let height = img.naturalHeight;

  if (width > MAX_DIM || height > MAX_DIM) {
    const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (rawDataUrl.length <= MAX_BASE64_LEN) return rawDataUrl;
    throw new Error("Изображение слишком большое");
  }
  ctx.drawImage(img, 0, 0, width, height);

  let encoded = canvas.toDataURL("image/webp", 0.86);
  if (!encoded.startsWith("data:image/webp")) {
    encoded = canvas.toDataURL("image/jpeg", 0.86);
  }
  if (encoded.length > MAX_BASE64_LEN) {
    encoded = canvas.toDataURL("image/jpeg", 0.72);
  }
  if (encoded.length > MAX_BASE64_LEN) {
    throw new Error("Скриншот слишком большой даже после сжатия (макс. 3 МБ)");
  }
  return encoded;
}
