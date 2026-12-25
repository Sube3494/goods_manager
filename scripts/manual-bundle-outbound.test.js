import { beforeEach, expect, mock, test } from "bun:test";

let created;
let deducted;
let products;
let order;
let hasOldOutbound;
let returned;
let stockOverrides;
let oldOutboundNote;
let trackInventory;
let failDeduction;
let replacementOutbound;
let transactionCalls;
const oldOutboundItems = [{ shopProductId: "main", quantity: 3 }];
const findOutbounds = async () => hasOldOutbound
  ? [{ id: "old-outbound", note: oldOutboundNote, status: "Completed", items: oldOutboundItems }]
  : replacementOutbound ? [replacementOutbound] : [];
const accessory = (id) => ({ id, shopProductId: id, name: id, quantity: 2 });
const tx = {
  $queryRaw: async () => [{ id: "order-1" }],
  autoPickOrder: {
    findFirst: async ({ where } = {}) => where?.id ? order : null,
    update: async ({ data }) => { Object.assign(order, data); return order; },
    create: async ({ data }) => {
      order = { id: "order-1", ...data, items: data.items.create };
      return order;
    },
  },
  autoPickOrderItem: { update: async ({ data }) => { order.items[0].rawPayload = data.rawPayload; } },
  user: { findUnique: async () => ({ permissions: [] }) },
  product: { findMany: async () => [] },
  shopProduct: {
    findMany: async ({ where } = {}) => where?.OR
      ? products.filter((p) => where.OR.some((condition) => condition.sku === p.sku || condition.jdSkuId === p.jdSkuId && p.jdSkuId))
      : where?.id?.in
        ? products.filter((p) => where.id.in.includes(p.id) && (!where.shopId || p.shopId === where.shopId) && !p.isDiscontinued)
        : products,
    findFirst: async ({ where } = {}) => where?.id
      ? products.find((p) => p.id === where.id && (!where.shopId || p.shopId === where.shopId))
      : where?.OR
        ? products.find((p) => (!where.shopId || p.shopId === where.shopId)
          && where.OR.some((condition) => Object.entries(condition).every(([key, value]) => p[key] === value)))
        : products[0],
    findUnique: async ({ where }) => products.find((p) => p.id === where.id),
  },
  purchaseOrderItem: {
    aggregate: async ({ where, _sum }) => ({ _sum: _sum.remainingQuantity
      ? { remainingQuantity: stockOverrides.get(where.shopProductId) ?? (where.shopProductId === "removed" ? 0 : 20) }
      : { quantity: 0 } }),
    findMany: async () => [],
  },
  outboundOrder: {
    findMany: findOutbounds,
    create: async ({ data }) => {
      created = data;
      if (trackInventory) replacementOutbound = { id: "outbound-1", note: data.note, status: "Normal", items: data.items.create };
      return { id: "outbound-1" };
    },
  },
};
const db = {
  ...tx,
  autoPickOrderItem: {
    findFirst: async () => ({ ...order.items[0], order }),
  },
  shop: { findFirst: async () => ({ id: "shop-1", name: "测试店" }) },
  autoPickOrder: { findFirst: async () => order, findUnique: async () => null, update: async () => order },
  outboundOrder: { findMany: findOutbounds },
  $transaction: async (callback) => {
    transactionCalls++;
    const snapshot = structuredClone({ order, hasOldOutbound, returned, created, deducted, stockOverrides, replacementOutbound });
    try { return await callback(tx); }
    catch (error) {
      ({ order, hasOldOutbound, returned, created, deducted, stockOverrides, replacementOutbound } = snapshot);
      throw error;
    }
  },
};
mock.module("../src/lib/prisma", () => ({ default: db }));
mock.module("../src/lib/catalogPrisma", () => ({ default: db }));
mock.module("../src/lib/auth", () => ({ getAuthorizedUser: async () => ({ id: "user-1" }) }));
mock.module("../src/lib/outboundReturns", () => ({ returnOutboundOrderById: async (_user, _id, _reason, transaction) => {
  if (trackInventory) {
    expect(transaction).toBe(tx);
    for (const item of hasOldOutbound ? oldOutboundItems : replacementOutbound.items) {
      stockOverrides.set(item.shopProductId, (stockOverrides.get(item.shopProductId) ?? 20) + item.quantity);
    }
    replacementOutbound = null;
  }
  hasOldOutbound = false;
  returned++;
} }));
mock.module("../src/services/inventoryService", () => ({ InventoryService: {
  processOutboundFIFO: async (_tx, _user, items) => {
    if (failDeduction) throw new Error("模拟扣库存失败");
    if (trackInventory) {
      expect(_tx).toBe(tx);
      for (const item of items) stockOverrides.set(item.shopProductId, (stockOverrides.get(item.shopProductId) ?? 20) - item.quantity);
    }
    deducted = items;
    return items.map(() => ({ totalCost: 10 }));
  },
} }));
mock.module("../src/lib/storage", () => ({ getStorageStrategy: async () => ({ resolveUrl: (url) => url }) }));
const { backfillPlatformIdsForSyncedAutoPickOrder, createOutboundFromAutoPickOrder, readAutoPickPlatformProductIdForMatch } = await import("../src/lib/autoPickOrders");
const { PATCH } = await import("../src/app/api/orders/[id]/items/[itemId]/match/route");
const { POST: adoptImage } = await import("../src/app/api/orders/[id]/items/[itemId]/adopt-image/route");
const { POST: importOffline } = await import("../src/app/api/orders/import-offline/route");
const remove = (currentBundleItems) => PATCH(new Request("http://localhost/api/orders/order-1/items/item-1/match", {
  method: "PATCH", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ removeComponentIndex: 1, currentBundleItems }),
}), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });
const replaceItems = (items) => PATCH(new Request("http://localhost/api/orders/order-1/items/item-1/match", {
  method: "PATCH", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ orderOnlyReplacement: true, productId: items.map(({ id }) => id).join("+"), items }),
}), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });
const replace = (id, quantity) => replaceItems([{ id, quantity }]);

beforeEach(() => {
  created = null;
  deducted = null;
  hasOldOutbound = false;
  returned = 0;
  stockOverrides = new Map();
  oldOutboundNote = "平台单号: bundle-order";
  trackInventory = false;
  failDeduction = false;
  replacementOutbound = null;
  transactionCalls = 0;
  products = ["main", "kept", "removed"].map((id) => ({
    id, shopId: "shop-1", productId: null, sourceProductId: null, productName: id, sku: id, stock: id === "removed" ? 0 : 20,
    shop: { id: "shop-1", name: "测试店" },
  }));
  products[0].isBundle = true;
  products[0].bundleItems = [accessory("kept"), accessory("removed")];
  order = {
    id: "order-1", userId: "user-1", platform: "美团", orderNo: "bundle-order", status: "已完成",
    actualPaid: 10000, orderTime: new Date(),
    rawPayload: { systemMeta: { resolvedShop: { id: "shop-1", name: "测试店" } } },
    items: [{ id: "item-1", productName: "main", productNo: "main", quantity: 3, rawPayload: {
      manualBundleItemsOverride: true,
      manualMatchedProduct: {
        id: "main", shopProductId: "main", name: "main", sourceType: "shopProduct",
        isManual: false, matchMethod: "sku", isBundle: false, bundleItems: [],
      },
    } }],
  };
});

test("线下录单直接使用选中的店铺商品出库，同源副本不会替代所选商品", async () => {
  products[0].productId = "catalog-1";
  products[0].isBundle = false;
  products[0].bundleItems = [];
  products[1].sourceProductId = "catalog-1";
  const response = await importOffline(new Request("http://localhost/api/orders/import-offline", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      shopId: "shop-1", actualPaid: 100, orderTime: "2026-12-13 10:00:00",
      items: [{ productId: "catalog-1", shopProductId: "main", productName: "main", quantity: 2 }],
    }),
  }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ outbound: { success: true } });
  expect(order.items[0].rawPayload.manualMatchedProduct).toMatchObject({
    id: "main", productId: "catalog-1", shopProductId: "main", sourceType: "shopProduct",
  });
  expect(deducted).toHaveLength(1);
  expect(deducted[0]).toMatchObject({ shopProductId: "main", quantity: 2 });
});

test("旧线下单漏存店铺商品 ID 时只恢复当前店铺内唯一的商品", async () => {
  order.platform = "线下交易";
  order.rawPayload.isManualOffline = true;
  order.items[0].rawPayload = {
    manualMatchedProduct: { id: "catalog-1", name: "main", sourceType: "shopProduct", isManual: true },
  };
  products[0].productId = "catalog-1";
  products[0].isBundle = false;
  products[0].bundleItems = [];
  products[1].sourceProductId = "catalog-1";
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("店铺商品匹配冲突");
  expect(deducted).toBeNull();

  products[1].shopId = "shop-2";
  products[1].shop = { id: "shop-2", name: "另一门店" };
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted[0]).toMatchObject({ shopProductId: "main", quantity: 3 });
});

test("线下录单拒绝将其他门店的商品记入当前门店", async () => {
  products[0].shopId = "shop-2";
  const originalOrder = order;
  const response = await importOffline(new Request("http://localhost/api/orders/import-offline", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      shopId: "shop-1", actualPaid: 100, orderTime: "2026-12-13 10:00:00",
      items: [{ shopProductId: "main", productName: "main", quantity: 2 }],
    }),
  }));
  expect(response.status).toBe(400);
  expect(order).toBe(originalOrder);
  expect(deducted).toBeNull();
});

test("移除部分固定配件后，只校验并扣减本体及保留配件", async () => {
  Object.assign(order.items[0].rawPayload.manualMatchedProduct, { isBundle: true, bundleItems: [accessory("kept")] });
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "main", quantity: 3 }, { shopProductId: "kept", quantity: 6 },
  ]);
  expect(created.items.create).toHaveLength(2);
  expect(created.items.create.map((item) => item.costSnapshot.salesQuantity)).toEqual([3, 0]);
});

test("本单换货后拒绝用原美团订单图更新店铺商品主图", async () => {
  const updateImage = (shopProductId) => adoptImage(new Request("http://localhost/api/orders/order-1/items/item-1/adopt-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shopProductId }),
  }), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });

  order.status = "待配送";
  const sameCodeOnly = await updateImage("main");
  expect(sameCodeOnly.status).toBe(409);
  products[0].meituanSkuId = "123456789012";
  order.items[0].platformSkuId = "123456789012";
  const beforeReplacement = await updateImage("main");
  expect(beforeReplacement.status).toBe(400);
  expect(await beforeReplacement.json()).toEqual({ error: "当前美团订单没有商品图" });

  order.items[0].thumb = "https://example.com/meituan-product.jpg";
  expect((await replace("kept", 1)).status).toBe(200);
  for (const shopProductId of ["main", "kept"]) {
    const response = await updateImage(shopProductId);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "该订单商品已换货，无法使用原订单图更新店铺商品主图" });
  }
});

test("本单换货保留原下单商品和平台规格，仅按选择的替代品和数量出库", async () => {
  order.status = "待配送";
  order.items[0].platformSkuId = "123456789012";
  const result = await replace("kept", 1);
  expect(result.status).toBe(200);
  expect(order.items[0]).toMatchObject({ productName: "main", productNo: "main", platformSkuId: "123456789012", quantity: 3 });
  expect(order.items[0].rawPayload.manualMatchedProduct).toMatchObject({ shopProductId: "kept", quantity: 1, orderOnlyReplacement: true });
  expect(await backfillPlatformIdsForSyncedAutoPickOrder("user-1", "order-1")).toEqual({ count: 0, details: [] });
  expect(deducted).toBeNull();
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted).toEqual([expect.objectContaining({ shopProductId: "kept", quantity: 1 })]);
  expect(created.items.create[0].costSnapshot.salesQuantity).toBe(1);
});

test("本单换货拦截错误门店和库存不足", async () => {
  const original = order.items[0].rawPayload;
  products.find((product) => product.id === "kept").shopId = "other-shop";
  expect((await replace("kept", 1)).status).toBe(404);
  expect((await replace("removed", 1)).status).toBe(409);
  expect(order.items[0].rawPayload).toBe(original);
  expect(returned).toBe(0);
});

test("已完成订单换货原子恢复原库存并按替代品更正出库，保留订单金额和状态", async () => {
  hasOldOutbound = trackInventory = true;
  stockOverrides.set("main", 0);
  order.items[0].platformSkuId = "123456789012";
  products[0].meituanSkuId = "123456789012";
  const response = await replace("kept", 2);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ outboundUpdated: true });
  expect(transactionCalls).toBe(1);
  expect(returned).toBe(1);
  expect(stockOverrides.get("main")).toBe(3);
  expect(stockOverrides.get("kept")).toBe(18);
  expect(deducted).toEqual([expect.objectContaining({ shopProductId: "kept", quantity: 2 })]);
  expect(created.items.create[0]).toMatchObject({ shopProductId: "kept", costSnapshot: { totalCost: 10 } });
  expect(order).toMatchObject({ status: "已完成", actualPaid: 10000 });
  expect(order.items[0]).toMatchObject({ productName: "main", quantity: 3, platformSkuId: "123456789012" });
  expect(products[0].meituanSkuId).toBe("123456789012");
  expect(order.rawPayload.systemMeta.autoOutbound).toMatchObject({ status: "success", outboundOrderId: "outbound-1" });
  expect(order.items[0].rawPayload.orderReplacementHistory[0]).toMatchObject({
    operatorId: "user-1", correctedOutbound: true, previousMatch: { shopProductId: "main" }, replacement: { shopProductId: "kept" },
  });
});

test("已出库组合换货可复用原先扣减的库存，整单按替代组合重建", async () => {
  hasOldOutbound = trackInventory = true;
  products[0].isBundle = false;
  products[0].bundleItems = [];
  stockOverrides.set("main", 0);
  const response = await replaceItems([{ id: "main", quantity: 2 }, { id: "kept", quantity: 1 }]);
  expect({ status: response.status, body: await response.json() }).toMatchObject({ status: 200 });
  expect(stockOverrides.get("main")).toBe(1);
  expect(stockOverrides.get("kept")).toBe(19);
  expect(created.items.create.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "main", quantity: 2 }, { shopProductId: "kept", quantity: 1 },
  ]);
});

test("已出库换货库存不足或扣库失败时，恢复原匹配、原出库及库存", async () => {
  hasOldOutbound = trackInventory = true;
  const original = structuredClone(order);
  expect((await replace("removed", 1)).status).toBe(409);
  expect(order).toEqual(original);
  expect(hasOldOutbound).toBe(true);
  expect(returned).toBe(0);
  expect(created).toBeNull();
  expect(stockOverrides.size).toBe(0);
  failDeduction = true;
  expect((await replace("kept", 1)).status).toBe(500);
  expect(order).toEqual(original);
  expect(hasOldOutbound).toBe(true);
  expect(stockOverrides.size).toBe(0);
});

test("已出库换货保留其他商品和数量，重复提交不会重复扣减", async () => {
  hasOldOutbound = trackInventory = true;
  order.items.push({ id: "item-2", productName: "kept", quantity: 2, rawPayload: {
    manualMatchedProduct: { id: "kept", shopProductId: "kept", name: "kept", sourceType: "shopProduct", isManual: true },
  } });
  const response = await replace("kept", 1);
  expect({ status: response.status, body: await response.json() }).toMatchObject({ status: 200 });
  expect(deducted).toEqual([expect.objectContaining({ shopProductId: "kept", quantity: 3 })]);
  expect(stockOverrides.get("kept")).toBe(17);
  expect((await replace("kept", 1)).status).toBe(200);
  expect(stockOverrides.get("kept")).toBe(17);
  expect(stockOverrides.get("main")).toBe(23);
});

test("退货、退款和取消订单不能通过换货更正出库", async () => {
  hasOldOutbound = true;
  const original = structuredClone(order);
  oldOutboundNote += '\n[RETURN_META]' + JSON.stringify([{ id: "return-1", createdAt: new Date().toISOString(), reason: "客户退货", items: [{ outboundOrderItemId: "item", quantity: 1 }] }]) + '[/RETURN_META]';
  expect((await replace("kept", 1)).status).toBe(409);
  expect(order).toEqual(original);
  for (const status of ["已取消", "已退款"]) {
    order.status = status;
    expect((await replace("kept", 1)).status).toBe(409);
  }
  expect(returned).toBe(0);
});

test("本单组合换货仅按各替代商品所选数量出库，并保留平台关联", async () => {
  order.status = "待配送";
  order.items[0].platformSkuId = "123456789012";
  products[0].meituanSkuId = "123456789012";
  products.push({ id: "extra", shopId: "shop-1", productName: "替代二", sku: "extra", shop: { id: "shop-1", name: "测试店" } });
  const result = await replaceItems([{ id: "extra", quantity: 2 }, { id: "kept", quantity: 1 }]);
  expect(result.status).toBe(200);
  expect(order.items[0]).toMatchObject({ productName: "main", productNo: "main", platformSkuId: "123456789012", quantity: 3 });
  expect(order.items[0].rawPayload.manualMatchedProduct).toMatchObject({
    orderOnlyReplacement: true,
    isCompositeMatch: true,
    compositeItems: [{ shopProductId: "extra", quantity: 2 }, { shopProductId: "kept", quantity: 1 }],
  });
  expect(await backfillPlatformIdsForSyncedAutoPickOrder("user-1", "order-1")).toEqual({ count: 0, details: [] });
  expect(products[0].meituanSkuId).toBe("123456789012");
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "extra", quantity: 2 }, { shopProductId: "kept", quantity: 1 },
  ]);
});

test("本单组合换货拒绝跨店、缺货和非法数量，保留原匹配", async () => {
  order.status = "待配送";
  const original = order.items[0].rawPayload;
  const items = [{ id: "kept", quantity: 1 }, { id: "removed", quantity: 1 }];
  expect((await replaceItems(items)).status).toBe(409);
  expect((await replaceItems([{ id: "kept", quantity: 1.5 }, items[1]])).status).toBe(400);
  products.find((product) => product.id === "removed").shopId = "other-shop";
  expect((await replaceItems(items)).status).toBe(400);
  expect(order.items[0].rawPayload).toBe(original);
});

test("换货后添加配件沿用替代品，过期门店参数不会把主商品切回原商品", async () => {
  order.status = "待配送";
  order.items[0].platformSkuId = "123456789012";
  products.push({ id: "extra", shopId: "shop-1", productName: "新配件", sku: "extra", stock: 20, shop: { id: "shop-1", name: "测试店" } });
  expect((await replace("kept", 1)).status).toBe(200);

  const result = await PATCH(new Request("http://localhost/api/orders/order-1/items/item-1/match", {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isAddingComponent: true, productId: "extra", shopId: "old-shop", quantity: 2 }),
  }), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });
  expect(result.status).toBe(200);
  expect((await result.json()).matchedProduct).toMatchObject({ shopProductId: "kept", orderOnlyReplacement: true, quantity: 1 });
  expect(order.items[0].rawPayload.manualMatchedProduct.bundleItems).toEqual([
    expect.objectContaining({ shopProductId: "extra", quantity: 2 }),
  ]);
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "kept", quantity: 1 }, { shopProductId: "extra", quantity: 2 },
  ]);
});

test("移除全部固定配件后，空清单不恢复商品库配置", async () => {
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted).toHaveLength(1);
  expect(created.items.create[0]).toMatchObject({ shopProductId: "main", quantity: 3 });
  expect(created.items.create[0].costSnapshot.salesQuantity).toBe(3);
});

test("同商品同时作为配件和单品售出时，只记录单品销量", async () => {
  Object.assign(order.items[0].rawPayload.manualMatchedProduct, { isBundle: true, bundleItems: [accessory("kept")] });
  products.find((product) => product.id === "kept").meituanSkuId = "123456789012";
  order.items.push({
    id: "item-2", productName: "kept", productNo: "kept", platformSkuId: "123456789012", quantity: 2,
    rawPayload: {},
  });
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(created.items.create.find((item) => item.shopProductId === "kept")).toMatchObject({
    quantity: 8, costSnapshot: { salesQuantity: 2 },
  });
});

test("推单出库只按当前平台的完整商品 ID 匹配", async () => {
  order.items[0].rawPayload = {};
  order.items[0].productNo = "kept+removed";
  order.items[0].platformSkuId = "MT-313";
  products[0].meituanSkuId = "MT-312,MT-313";
  products[0].isBundle = false;
  products[0].bundleItems = [];
  products[1].jdSkuId = "MT-313";
  products[2].meituanSkuId = "313";

  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map((item) => item.shopProductId)).toEqual(["main"]);
});

test("库内编码相同也不会自动出库或反向绑定平台商品", async () => {
  order.items[0].rawPayload = { sku_code: "kept" };
  order.items[0].productNo = "kept";
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("平台商品 ID 未提供");

  order.items[0].platformSkuId = "unmapped";
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("平台商品 ID unmapped");
  const backfill = await backfillPlatformIdsForSyncedAutoPickOrder("user-1", "order-1");
  expect(backfill).toMatchObject({ count: 0, details: [{ reason: "no-shop-product-match" }] });
  expect(created).toBeNull();
});

test("同店的同平台商品 ID 重复时不自动扣减库存", async () => {
  order.items[0].rawPayload = {};
  order.items[0].platformSkuId = "MT-313";
  products[0].meituanSkuId = "MT-313";
  products[1].meituanSkuId = "MT-313";
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("店铺商品匹配冲突");
  expect(deducted).toBeNull();
});

test("旧订单的商家编码不能冒充平台 ID", () => {
  expect(readAutoPickPlatformProductIdForMatch("京东", { productNo: "B031", sku_code: "B031" }, "031")).toBe("");
  expect(readAutoPickPlatformProductIdForMatch("美团", {
    productNo: "B031", goods_extra: '{"original_sku_id":"MT-031"}',
  }, "031")).toBe("MT-031");
});

test("历史订单显式保存空配件清单时，也不恢复固定配件", async () => {
  delete order.items[0].rawPayload.manualBundleItemsOverride;
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted).toHaveLength(1);
});

test("未手动调整配件的订单继续校验固定配置中的缺货配件", async () => {
  products[0].meituanSkuId = "123456789012";
  order.items[0].platformSkuId = "123456789012";
  delete order.items[0].rawPayload.manualBundleItemsOverride;
  delete order.items[0].rawPayload.manualMatchedProduct.bundleItems;
  delete order.items[0].rawPayload.manualMatchedProduct.isBundle;
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({
    ok: false, reason: "insufficient-stock",
    insufficientItems: [expect.objectContaining({ shopProductId: "removed", quantity: 6 })],
  });
  expect(deducted).toBeNull();
  expect(created).toBeNull();
});

test("旧页面移除接口保留商品关联，把整单展示数量还原成每份数量，并重建出库", async () => {
  hasOldOutbound = true;
  const response = await remove([
    { name: "kept", sku: "kept", quantity: 6 },
    { name: "removed", sku: "removed", quantity: 6 },
  ]);
  expect(response.status).toBe(200);
  expect(returned).toBe(1);
  expect(order.items[0].rawPayload.manualMatchedProduct.bundleItems).toEqual([
    expect.objectContaining({ shopProductId: "kept", quantity: 2 }),
  ]);
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "main", quantity: 3 }, { shopProductId: "kept", quantity: 6 },
  ]);
});

test("修复前已保存的无关联配件重新出库时恢复数量与店铺关联", async () => {
  Object.assign(order.items[0].rawPayload.manualMatchedProduct, {
    isBundle: true, bundleItems: [{ name: "kept", sku: "kept", quantity: 6 }],
  });
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted[1]).toMatchObject({ shopProductId: "kept", quantity: 6 });
});

test("新版页面传递每份配件配置，移除后再移除不会重复放大数量", async () => {
  hasOldOutbound = true;
  expect((await remove([accessory("kept"), accessory("removed")])).status).toBe(200);
  expect(deducted[1]).toMatchObject({ shopProductId: "kept", quantity: 6 });
  hasOldOutbound = true;
  const response = await PATCH(new Request("http://localhost/api/orders/order-1/items/item-1/match", {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ removeComponentIndex: 0,
      currentBundleItems: order.items[0].rawPayload.manualMatchedProduct.bundleItems }),
  }), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });
  expect(response.status).toBe(200);
  expect(deducted).toHaveLength(1);
  expect(deducted[0]).toMatchObject({ shopProductId: "main", quantity: 3 });
  expect(order.items[0].rawPayload.manualMatchedProduct.bundleItems).toEqual([]);
});

test("保留配件无法关联时，移除接口不保存且不退回旧出库", async () => {
  hasOldOutbound = true;
  const originalPayload = order.items[0].rawPayload;
  // 按 SKU 查询没有匹配项。
  const findMany = db.shopProduct.findMany;
  db.shopProduct.findMany = async () => [];
  try {
    expect((await remove([
      { name: "missing", sku: "missing", quantity: 3 },
      { name: "removed", sku: "removed", quantity: 6 },
    ])).status).toBe(500);
    expect(returned).toBe(0);
    expect(order.items[0].rawPayload).toBe(originalPayload);
  } finally {
    db.shopProduct.findMany = findMany;
  }
});

function setCopiedComposite(entry) {
  products.unshift({
    id: "original", shopId: "other-shop", productId: null, sourceProductId: "shared-source",
    productName: "原商品", sku: "original", stock: 20,
    shop: { id: "other-shop", name: "原店铺" },
  });
  products.find((p) => p.id === "kept").sourceProductId = "shared-source";
  Object.assign(order.items[0].rawPayload.manualMatchedProduct, {
    id: "main+kept", shopProductId: "main+kept", isCompositeMatch: true,
    compositeItems: [entry], bundleItems: [],
  });
}

test("复制商品重新组合匹配后，只扣当前店铺明确选择的商品", async () => {
  setCopiedComposite({ id: "kept", shopProductId: "kept", productId: "shared-source", quantity: 2 });
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted).toEqual([expect.objectContaining({ shopProductId: "kept", quantity: 2 })]);
});

test("同店多个复制商品共享来源时，明确选择的 ID 优先于来源匹配", async () => {
  setCopiedComposite({ shopProductId: "kept", productId: "shared-source", quantity: 2 });
  products.find((p) => p.id === "main").sourceProductId = "shared-source";
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted[0].shopProductId).toBe("kept");
});

test("历史组合保留原店铺 ID 时，通过来源唯一关联当前店铺副本", async () => {
  setCopiedComposite({ shopProductId: "original", quantity: 2 });
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted[0].shopProductId).toBe("kept");
});

test("当前店铺没有对应副本时，不回退扣减原店铺库存", async () => {
  setCopiedComposite({ shopProductId: "original", quantity: 2 });
  products.find((p) => p.id === "kept").sourceProductId = null;
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("无法唯一关联当前店铺商品");
  expect(deducted).toBeNull();
  expect(created).toBeNull();
});

test("当前店铺有多个同来源副本时，要求重新选择具体商品", async () => {
  setCopiedComposite({ shopProductId: "original", quantity: 2 });
  products.find((p) => p.id === "main").sourceProductId = "shared-source";
  await expect(createOutboundFromAutoPickOrder("user-1", "order-1")).rejects.toThrow("无法唯一关联当前店铺商品");
  expect(deducted).toBeNull();
  expect(created).toBeNull();
});

test("组合匹配编辑后沿用各商品带入的配件数量，移除项不再扣减", async () => {
  order.status = "待配送";
  products.push({
    id: "second", shopId: "shop-1", productName: "第二款", sku: "second", stock: 20,
    shop: { id: "shop-1", name: "测试店" },
  });
  expect((await replaceItems([{ id: "main", quantity: 2 }, { id: "second", quantity: 1 }])).status).toBe(200);
  const inheritedItems = [accessory("kept"), accessory("removed")].map((item) => ({
    ...item, quantity: 4, quantityMode: "total", catalogAccessory: true,
  }));
  expect((await remove(inheritedItems)).status).toBe(200);
  const match = order.items[0].rawPayload.manualMatchedProduct;
  expect(match.compositeAccessoriesOverride).toBe(true);
  expect(match.bundleItems.map(({ shopProductId, quantity, quantityMode }) => ({ shopProductId, quantity, quantityMode }))).toEqual([
    { shopProductId: "kept", quantity: 4, quantityMode: "total" },
  ]);
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "main", quantity: 2 },
    { shopProductId: "second", quantity: 1 },
    { shopProductId: "kept", quantity: 4 },
  ]);
  expect(created.items.create.find((item) => item.shopProductId === "kept").costSnapshot.salesQuantity).toBe(0);
});

test("两款商品各自带配件时，添加新配件会保留原有配件且不重复扣减", async () => {
  order.status = "待配送";
  const shop = { id: "shop-1", name: "测试店" };
  products.push(
    { id: "second", shopId: shop.id, productName: "第二款", sku: "second", stock: 20, shop, isBundle: true, bundleItems: [accessory("second-addon")] },
    { id: "second-addon", shopId: shop.id, productName: "第二款配件", sku: "second-addon", stock: 20, shop },
    { id: "gift", shopId: shop.id, productName: "额外配件", sku: "gift", stock: 20, shop },
  );
  products[0].bundleItems = [accessory("kept")];
  expect((await replaceItems([{ id: "main", quantity: 2 }, { id: "second", quantity: 1 }])).status).toBe(200);
  const inheritedItems = [
    { ...accessory("kept"), quantity: 4, quantityMode: "total", catalogAccessory: true },
    { ...accessory("second-addon"), quantityMode: "total", catalogAccessory: true },
  ];
  const response = await PATCH(new Request("http://localhost/api/orders/order-1/items/item-1/match", {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isAddingComponent: true, productId: "gift", quantity: 1, currentBundleItems: inheritedItems }),
  }), { params: Promise.resolve({ id: "order-1", itemId: "item-1" }) });
  expect(response.status).toBe(200);
  expect(await createOutboundFromAutoPickOrder("user-1", "order-1")).toMatchObject({ ok: true });
  expect(deducted.map(({ shopProductId, quantity }) => ({ shopProductId, quantity }))).toEqual([
    { shopProductId: "main", quantity: 2 },
    { shopProductId: "second", quantity: 1 },
    { shopProductId: "kept", quantity: 4 },
    { shopProductId: "second-addon", quantity: 2 },
    { shopProductId: "gift", quantity: 1 },
  ]);
});
