type MatchedOrderComponent = {
  id?: string;
  name?: string;
  sku?: string | null;
  image?: string | null;
  productId?: string | null;
  shopProductId?: string | null;
  quantity?: number;
};

export type MatchedCatalogProduct = {
  id: string;
  name: string;
  sku?: string | null;
  jdSkuId?: string | null;
  image?: string | null;
  sourceType: "product" | "shopProduct";
  productId?: string | null;
  shopProductId?: string | null;
  shopId?: string | null;
  shopName?: string | null;
  isManual?: boolean;
  ignoreOutbound?: boolean;
  orderOnlyReplacement?: boolean;
  matchMethod?: "manual" | "id" | "sku" | "outbound";
  isCompositeMatch?: boolean;
  compositeAccessoriesOverride?: boolean;
  compositeItems?: MatchedOrderComponent[];
  quantity?: number;
  isBundle?: boolean;
  bundleItems?: MatchedOrderComponent[];
};

export function readManualMatchedProduct(rawPayload: unknown): MatchedCatalogProduct | null {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const payloadObj = rawPayload as Record<string, unknown>;
  const candidate = payloadObj.manualMatchedProduct;
  if ((payloadObj.ignoreOutbound === true || payloadObj.isManualIgnored === true) && !candidate) {
    return {
      id: "__ignored__",
      name: "无需出库（纯取货/跑腿）",
      sku: "-",
      image: null,
      sourceType: "product",
      shopProductId: "__ignored__",
      shopName: null,
      isManual: true,
      ignoreOutbound: true,
    };
  }

  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }

  const record = candidate as Record<string, unknown>;
  const id = String(record.id || "").trim();
  const name = String(record.name || "").trim();
  const sourceType = record.sourceType === "product" ? "product" : "shopProduct";
  const shopProductId = String(record.shopProductId || "").trim() || (sourceType === "shopProduct" ? id : "");
  if (!id || !name) {
    return null;
  }

  return {
    id,
    name,
    sku: String(record.sku || "").trim() || null,
    image: String(record.image || "").trim() || null,
    sourceType,
    productId: String(record.productId || "").trim() || null,
    shopProductId: shopProductId || id,
    shopName: String(record.shopName || "").trim() || null,
    isManual: typeof record.isManual === "boolean" ? record.isManual : true,
    ...(record.orderOnlyReplacement === true ? { orderOnlyReplacement: true } : {}),
    matchMethod:
      record.matchMethod === "id" || record.matchMethod === "sku" || record.matchMethod === "outbound"
        ? record.matchMethod
        : "manual",
    isCompositeMatch: record.isCompositeMatch === true,
    compositeAccessoriesOverride: record.compositeAccessoriesOverride === true,
    compositeItems: Array.isArray(record.compositeItems) ? record.compositeItems : undefined,
    quantity: Number(record.quantity || 0) > 0 ? Math.max(1, Number(record.quantity || 1) || 1) : undefined,
    isBundle: typeof record.isBundle === "boolean" ? record.isBundle : (Array.isArray(record.bundleItems) ? record.bundleItems.length > 0 : undefined),
    bundleItems: Array.isArray(record.bundleItems) ? record.bundleItems : undefined,
  };
}

export function isManualDeliveryPlaceholderOrderItem(item: {
  productName?: string | null;
  productNo?: string | null;
  rawPayload?: unknown;
}) {
  const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : null;
  return String(item.productNo || "").trim() === "__manual_delivery_placeholder__"
    || rawPayload?.isManualDeliveryPlaceholder === true
    || String(item.productName || "").trim() === "手工配送占位商品";
}

export function isOrderItemIgnoredOutbound(item: {
  rawPayload?: unknown;
}) {
  if (!item.rawPayload || typeof item.rawPayload !== "object" || Array.isArray(item.rawPayload)) {
    return false;
  }
  const raw = item.rawPayload as Record<string, unknown>;
  if (raw.ignoreOutbound === true || raw.isManualIgnored === true) {
    return true;
  }
  const manual = raw.manualMatchedProduct && typeof raw.manualMatchedProduct === "object" && !Array.isArray(raw.manualMatchedProduct)
    ? raw.manualMatchedProduct as Record<string, unknown>
    : null;
  if (manual?.ignoreOutbound === true) {
    return true;
  }
  return false;
}
