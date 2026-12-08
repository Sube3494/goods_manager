export function getMeituanOriginalImageUrl(value: string | null | undefined) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  const input = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;

  try {
    const url = new URL(input);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== "http:" && url.protocol !== "https:") return input;
    if (hostname !== "meituan.net" && !hostname.endsWith(".meituan.net")) return input;

    url.pathname = url.pathname.replace(/^\/\d+(?:\.\d+)?\//, "/");
    return url.toString();
  } catch {
    return input;
  }
}
