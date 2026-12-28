export const MAX_CHAT_IMAGES = 10;

export async function loadChatImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("图片无法读取，请选择其他图片"); });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40000000) throw new Error("图片分辨率过大，最多支持 4000 万像素");
    return image;
  } finally { URL.revokeObjectURL(url); }
}

async function renderChatImage(file: File): Promise<File> {
  const image = await loadChatImage(file);
  const sw = image.naturalWidth;
  const sh = image.naturalHeight;
  const scale = Math.min(1, 4096 / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale)); canvas.height = Math.max(1, Math.round(sh * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器不支持图片处理");
  context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.92, 0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= 5 * 1024 * 1024) return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  }
  throw new Error("图片处理后仍超过 5 MB，请选择较小的图片");
}

export async function prepareChatImage(file: File): Promise<File> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("请选择不超过 20 MB 的图片");
  if (!/\.(?:jpe?g|png|gif|bmp|webp|avif)$/i.test(file.name) && !/^image\/(jpeg|png|gif|bmp|x-ms-bmp|webp|avif)$/.test(file.type)) throw new Error("请选择 JPG、PNG、GIF、BMP、WebP 或 AVIF 图片");
  await loadChatImage(file);
  if (file.size <= 5 * 1024 * 1024 && /\.(?:jpe?g|png|gif|bmp)$/i.test(file.name)) return file;
  const processed = await renderChatImage(file);
  return new File([processed], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}
