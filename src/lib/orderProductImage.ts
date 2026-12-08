import type { AutoPickOrder } from "./types";

const ORDER_IMAGE_FIELDS = [
  "thumb", "image", "picture", "pic_url", "app_picture_url",
  "goods_image", "product_image", "productImage", "cover_image",
] as const;

export function readPushedOrderItemImage(rawPayload: Record<string, unknown> | null | undefined): string | null {
  for (const field of ORDER_IMAGE_FIELDS) {
    const value = rawPayload?.[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

// Patch every loaded occurrence without replacing pages or changing list order.
export function updateOrderProductImage(orders: AutoPickOrder[], shopProductId: string, image: string): AutoPickOrder[] {
  return orders.map((order) => {
    let changed = false;
    const items = order.items.map((item) => {
      const product = item.matchedProduct;
      if (!product || (product.shopProductId || (product.sourceType === "shopProduct" ? product.id : "")) !== shopProductId) {
        return item;
      }
      changed = true;
      return { ...item, matchedProduct: { ...product, image } };
    });
    return changed ? { ...order, items } : order;
  });
}
