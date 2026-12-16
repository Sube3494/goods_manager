import { normalizeJdSkuIds } from "./productJdSku";
import { normalizeShopNameKey } from "./shopIdentity";
import type { Product } from "./types";

type OrderMatchSource = {
  shopId: string;
  shopName?: string;
  itemName: string;
  sku?: string;
  platformSkuId?: string;
  platform?: string;
};

function normalizeName(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function getNameTerms(name: string) {
  const terms = new Set<string>();
  for (const part of name.match(/[a-z0-9]+|\p{Script=Han}+/gu) ?? []) {
    if (/^[a-z0-9]+$/.test(part)) {
      if (part.length >= 2) terms.add(part);
      continue;
    }
    for (let i = 0; i < part.length - 1; i++) {
      terms.add(part.slice(i, i + 2));
    }
  }
  return terms;
}

function getShopId(source: OrderMatchSource, products: Product[]) {
  if (source.shopId) return source.shopId;
  const shopNameKey = normalizeShopNameKey(source.shopName);
  if (!shopNameKey) return "";

  const ids = new Set(products
    .filter((product) => product.shopId && normalizeShopNameKey(product.shopName) === shopNameKey)
    .map((product) => product.shopId));
  return ids.size === 1 ? [...ids][0] : "";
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

const matchReasons = ["平台商品 ID 一致", "店内 SKU 一致", "商品名称一致", "订单标题包含商品名称", "品名关键词相近"] as const;

export function getOrderMatchRecommendation(source: OrderMatchSource, products: Product[]) {
  const shopId = getShopId(source, products);
  if (!shopId) return null;

  const orderName = normalizeName(source.itemName);
  const orderTerms = getNameTerms(orderName);
  const orderSku = source.sku?.trim().toUpperCase();
  const platformSkuId = source.platformSkuId?.trim();
  const recommendations: Array<{ product: Product; rank: number; similarity: number }> = [];

  for (const product of products) {
    if (product.shopId !== shopId || product.isDiscontinued || product.isPublic === false) continue;

    const name = normalizeName(product.name);
    const terms = getNameTerms(name);
    const sharedTerms = [...terms].filter((term) => orderTerms.has(term)).length;
    const similarity = terms.size ? sharedTerms / terms.size : 0;
    const matches = [
      Boolean(platformSkuId && getPlatformIds(product, source.platform).includes(platformSkuId)),
      Boolean(orderSku && orderSku === product.sku?.trim().toUpperCase()),
      Boolean(name && name === orderName),
      name.length >= 6 && terms.size >= 4 && orderName.includes(name),
      sharedTerms >= 5 && similarity >= 0.55,
    ];
    const rank = matches.indexOf(true);
    if (rank !== -1) recommendations.push({ product, rank, similarity });
  }

  recommendations.sort((a, b) => a.rank - b.rank || b.similarity - a.similarity);
  const [best, next] = recommendations;
  if (!best) return null;
  if (next?.rank === best.rank) {
    const isFuzzyMatch = best.rank === matchReasons.length - 1;
    if (!isFuzzyMatch || best.similarity - next.similarity < 0.1) return null;
  }
  return { product: best.product, reason: matchReasons[best.rank] };
}
