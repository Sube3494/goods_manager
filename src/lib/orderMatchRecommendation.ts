import { normalizeJdSkuIds } from "./productJdSku";
import type { Product } from "./types";

type OrderMatchSource = {
  shopId: string;
  itemName: string;
  sku?: string;
  platformSkuId?: string;
  platform?: string;
};

function normalizeName(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function getPlatformIds(product: Product, platform?: string) {
  switch (platform) {
    case "美团":
      return product.meituanSkuIds ?? [product.meituanSkuId];
    case "京东":
      return product.jdSkuIds ?? normalizeJdSkuIds(product.jdSkuId);
    case "淘宝":
      return [product.taobaoSkuId];
    case "抖店":
      return [product.doudianSkuId];
    default:
      return [];
  }
}

const matchReasons = ["平台商品 ID 一致", "店内 SKU 一致", "商品名称一致", "订单标题包含商品名称"] as const;

export function getOrderMatchRecommendation(source: OrderMatchSource, products: Product[]) {
  if (!source.shopId) return null;

  const orderName = normalizeName(source.itemName);
  const orderSku = source.sku?.trim().toUpperCase();
  const platformSkuId = source.platformSkuId?.trim();
  let best: { product: Product; reason: string } | null = null;
  let bestRank: number = matchReasons.length;
  let tied = false;

  for (const product of products) {
    if (product.shopId !== source.shopId || product.isDiscontinued || product.isPublic === false) continue;

    const name = normalizeName(product.name);
    const matches = [
      Boolean(platformSkuId && getPlatformIds(product, source.platform).includes(platformSkuId)),
      Boolean(orderSku && orderSku === product.sku?.trim().toUpperCase()),
      Boolean(name && name === orderName),
      name.length >= 6 && orderName.includes(name),
    ];
    const rank = matches.indexOf(true);
    if (rank === -1 || rank > bestRank) continue;

    if (rank === bestRank) {
      tied = true;
      continue;
    }
    best = { product, reason: matchReasons[rank] };
    bestRank = rank;
    tied = false;
  }

  return tied ? null : best;
}
