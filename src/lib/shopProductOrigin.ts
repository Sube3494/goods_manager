import { createHash } from "node:crypto";
import type { Prisma } from "../../prisma/generated-client";

export function importedProductId(shopId: string, sourceId: string) {
  const hash = createHash("sha256").update(JSON.stringify([shopId, sourceId])).digest("hex");
  return `c${hash.slice(0, 24)}`;
}

type ProductOrigin = {
  id: string;
  productId: string | null;
  sourceProductId: string | null;
};

// Old shop imports omitted provenance, but their deterministic IDs still prove
// which source row they came from. Never infer identity from names or shop SKUs.
export async function resolveShopProductOrigins(
  db: Pick<Prisma.TransactionClient, "shopProduct">,
  shopId: string,
  ownerUserId: string,
  items: ProductOrigin[],
) {
  const origins = new Map<string, string>();
  const missing = items.filter((item) => {
    const origin = item.sourceProductId || item.productId;
    if (origin) origins.set(item.id, origin);
    return !origin && /^c[0-9a-f]{24}$/.test(item.id);
  });
  if (!missing.length) return origins;

  const candidates = await db.shopProduct.findMany({
    where: { shop: { userId: ownerUserId } },
    select: { id: true, shopId: true, productId: true, sourceProductId: true },
  });
  const sourcesByShop = new Map<string, Map<string, typeof candidates[number]>>();
  const sourceForShop = (targetShopId: string) => {
    let sources = sourcesByShop.get(targetShopId);
    if (!sources) {
      sources = new Map(candidates
        .filter((item) => item.shopId !== targetShopId)
        .map((item) => [importedProductId(targetShopId, item.id), item]));
      sourcesByShop.set(targetShopId, sources);
    }
    return sources;
  };
  const resolve = (item: ProductOrigin, targetShopId: string, visited: Set<string>): string | undefined => {
    const origin = item.sourceProductId || item.productId;
    if (origin) return origin;
    if (visited.has(item.id)) return undefined;
    visited.add(item.id);
    const source = sourceForShop(targetShopId).get(item.id);
    return source ? resolve(source, source.shopId, visited) : undefined;
  };
  for (const item of missing) {
    const origin = resolve(item, shopId, new Set());
    if (origin) origins.set(item.id, origin);
  }
  return origins;
}
