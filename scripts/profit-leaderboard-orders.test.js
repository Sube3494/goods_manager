import { beforeEach, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { buildOutboundReturnMetaNote, repairBrushInventoryReturnNote } from "../src/lib/outboundReturnMeta";
import { getOrderGroup } from "../src/lib/orderGroups";
import { formatLocalDate, parseAsShanghaiTime } from "../src/lib/dateUtils";

let viewer;
let cookieValid;
let autoCompleteCalls;
let orderReads;
let outbounds;
let orderQueries;
let shopProducts;
let purchaseItems;
const order = {
  id: "order-1", userId: "member-1", orderNo: "TEST-PROFIT", platform: "线下交易", status: "已完成",
  orderTime: new Date("2026-10-15T04:00:00Z"), actualPaid: 100275, expectedIncome: 100275,
  platformCommission: 0, rawPayload: {}, delivery: null, items: [], shopId: null, shopAddress: null,
  createdAt: new Date("2026-10-15T04:00:00Z"), updatedAt: new Date("2026-10-15T04:00:00Z"),
};
const integration = { maiyatianCookie: "test-cookie" };
const dbModel = new Proxy({}, { get: (_, method) => async () => method === "count" ? 0 : method === "findUnique" || method === "findFirst" ? null : [] });
const db = new Proxy({
  user: { findUnique: async () => ({ permissions: { autoPickIntegration: integration }, shippingAddresses: [] }) },
  autoPickOrder: {
    findMany: async (query) => {
      orderReads++;
      orderQueries.push(query);
      return query.where?.customerIdentityVersion ? [] : [order];
    },
    count: async (query) => { orderQueries.push(query); return 1; },
  },
  outboundOrder: { findMany: async () => outbounds },
  shop: { findMany: async () => shopProducts.map(product => product.shop) },
  shopProduct: { findMany: async () => shopProducts },
  purchaseOrderItem: { findMany: async ({ where }) => purchaseItems.filter(item => {
    if (where.remainingQuantity?.gt !== undefined && !(item.remainingQuantity > where.remainingQuantity.gt)) return false;
    if (where.costPrice?.gt !== undefined) return item.costPrice > where.costPrice.gt;
    if (where.costPrice?.gte !== undefined) return item.costPrice >= where.costPrice.gte;
    return true;
  }) },
}, { get: (target, name) => target[name] || dbModel });
mock.module("../src/lib/prisma", () => ({ default: db }));
mock.module("../src/lib/auth", () => ({
  getAuthorizedUser: async () => viewer,
  getAuthorizedUserAny: async () => viewer,
}));
mock.module("../src/lib/storage", () => ({
  getStorageStrategy: async () => ({ resolveUrl: value => value.startsWith("//") ? `https:${value}` : value }),
}));
mock.module("../src/lib/autoPickAutoComplete", () => ({ processDueAutoCompleteJobs: async () => { autoCompleteCalls++; } }));
const autoPick = await import("../src/lib/autoPickOrders");
mock.module("../src/lib/autoPickOrders", () => ({
  ...autoPick,
  getAutoPickIntegrationConfigByUserId: async () => ({ ...integration, maiyatianCookies: [] }),
  testMaiyatianCookieConnection: async () => ({ ok: cookieValid }),
}));
const { GET } = await import("../src/app/api/orders/route");

beforeEach(() => {
  viewer = { id: "admin", role: "SUPER_ADMIN", email: "admin@example.test" };
  cookieValid = true;
  autoCompleteCalls = 0;
  orderReads = 0;
  orderQueries = [];
  outbounds = [];
  shopProducts = [];
  purchaseItems = [];
  order.rawPayload = {};
  order.platform = "线下交易";
  order.delivery = null;
  order.items = [];
});

test("正常配送单标记刷单后，订单、看板和排行榜均扣配送费", async () => {
  order.platform = "美团";
  order.rawPayload = { systemMeta: { mainSystemSelfDelivery: { triggered: true, manuallyMarked: true } } };
  const read = async () => {
    const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1&_metrics=1"));
    expect(response.status).toBe(200);
    return response.json();
  };
  const withoutDelivery = await read();
  order.delivery = { logisticName: "第三方配送", sendFee: 550 };
  const withDelivery = await read();
  expect(withDelivery.items[0].pureProfit).toBe(withoutDelivery.items[0].pureProfit - 550);
  expect(withDelivery.summary.pureProfit).toBe(withoutDelivery.summary.pureProfit - 550);
  const leaderboard = await GET(new NextRequest("http://localhost/api/orders?_leaderboard=1&userId=member-1"));
  expect((await leaderboard.json()).pureProfit).toBe(withDelivery.summary.pureProfit / 100);
});

test("订单列表、总数和汇总查询排除已删除订单，搜索筛选也不能重新带出", async () => {
  const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1&_metrics=1&query=TEST&status=已取消"));
  expect(response.status).toBe(200);
  expect(orderQueries.length).toBeGreaterThan(0);
  for (const query of orderQueries) {
    const where = JSON.stringify(query.where);
    expect(where).toContain('"NOT":{"OR":[{"status":{"contains":"删除"');
    expect(where).toContain('"equals":"delete"');
    expect(where).toContain('"equals":"deleted"');
  }
});

test.each([
  ["京东", true], ["淘宝", true], ["抖店", true], ["线下交易", false],
])("%s 订单只把平台推送图标记为平台订单图", async (platform, hasPlatformImage) => {
  const image = "https://example.com/ordered.jpg";
  order.platform = platform;
  order.items = [{ id: "item-1", productName: "原商品", productNo: "S001", quantity: 1, thumb: image, rawPayload: {} }];

  const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1"));
  expect(response.status).toBe(200);
  expect((await response.json()).items[0].items[0]).toMatchObject({
    thumb: image, platformImage: hasPlatformImage ? image : null,
  });
});

test("只读成员订单面板从历史推送字段读取商品缩略图和美团原图", async () => {
  viewer = { id: "viewer", role: "USER", permissions: { "members:orders:all": true } };
  order.platform = "美团";
  order.items = [{
    id: "item-1", productName: "原商品", quantity: 1, thumb: null,
    rawPayload: { thumb: " ", productImage: "//p0.meituan.net/200.200/waimai/photo.jpg" },
  }];

  const response = await GET(new NextRequest("http://localhost/api/orders?memberView=all&userId=member-1"));
  expect(response.status).toBe(200);
  expect((await response.json()).items[0].items[0]).toMatchObject({
    thumb: "https://p0.meituan.net/200.200/waimai/photo.jpg",
    platformImage: "https://p0.meituan.net/waimai/photo.jpg",
  });
});

test("订单接口从可用采购批次读取零成本，并在出库后保留零成本", async () => {
  const shop = { id: "shop-1", name: "南山店" };
  order.platform = "线下交易";
  order.rawPayload = { systemMeta: { resolvedShop: shop } };
  order.items = [{ id: "service-item", productName: "专人配送", productNo: "S001", quantity: 1, rawPayload: {
    manualMatchedProduct: { id: "shop-product-1", shopProductId: "shop-product-1", name: "专人配送", sourceType: "shopProduct" },
  } }];
  shopProducts = [{ id: "shop-product-1", sku: "S001", productName: "专人配送", stock: 10, shop }];
  purchaseItems = [{
    id: "zero-batch", purchaseOrderId: "PO-test", shopProductId: "shop-product-1",
    quantity: 10, remainingQuantity: 10, costPrice: 0, shopProduct: { shopId: shop.id },
  }];
  const read = async () => {
    const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1"));
    expect(response.status).toBe(200);
    return (await response.json()).items[0];
  };
  const before = await read();
  expect(before.items[0].matchedProduct).toMatchObject({ costPrice: 0, costSource: "current" });

  outbounds = [{ id: "out-1", status: "Confirmed", note: "平台单号:TEST-PROFIT", items: [{
    id: "out-item-1", quantity: 1, productId: null, shopProductId: "shop-product-1",
    costSnapshot: { batches: [{ purchaseOrderItemId: "zero-batch", quantity: 1, unitCost: 0 }] },
  }] }];
  const after = await read();
  expect(after.items[0].matchedProduct).toMatchObject({ costPrice: 0, costSource: "outbound" });
  expect(after.productCostStatus).toBe("ready");
  expect(after.pureProfit).toBe(100275);
});

test("订单接口提供待配送采购运费，且仅有成本权限的用户可见", async () => {
  const shop = { id: "shop-1", name: "南山店" };
  order.status = "待配送";
  try {
    order.rawPayload = { systemMeta: { resolvedShop: shop } };
    order.platform = "美团";
    order.items = [{ id: "camera-item", productName: "相机", productNo: "N046", platformSkuId: "40002", quantity: 1, rawPayload: {} }];
    shopProducts = [{ id: "camera", sku: "N046", meituanSkuId: "40002", productName: "相机", stock: 5, shop }];
    purchaseItems = [{
      id: "camera-batch", purchaseOrderId: "PO-camera", shopProductId: "camera",
      quantity: 5, remainingQuantity: 5, costPrice: 85, shopProduct: { shopId: shop.id },
      purchaseOrder: { shippingFees: 10, extraFees: 0, items: [{ id: "camera-batch", quantity: 5, costPrice: 85 }] },
    }];
    const read = async () => {
      const response = await GET(new NextRequest("http://localhost/api/orders?memberView=all&userId=member-1"));
      expect(response.status).toBe(200);
      return (await response.json()).items[0].items[0].matchedProduct;
    };

    expect(await read()).toMatchObject({ costPrice: 85, estimatedPurchaseCost: { unitCost: 87, feeLabel: "采购运费" } });
    viewer = { id: "viewer", role: "USER", permissions: { "members:orders:all": true } };
    expect(await read()).not.toHaveProperty("estimatedPurchaseCost");
  } finally {
    order.status = "已完成";
  }
});

test("订单列表只按当前平台商品 ID 关联，编码和其他平台同号都不会命中", async () => {
  const shop = { id: "shop-1", name: "南山店" };
  order.platform = "美团";
  order.rawPayload = { systemMeta: { resolvedShop: shop } };
  shopProducts = [
    { id: "same-code", sku: "A12", jdSkuId: "MT-42", productName: "库内编码相同", shop },
    { id: "different-platform-id", sku: "MT-42", meituanSkuId: "42", productName: "近似平台 ID", shop },
    { id: "correct", sku: "C12", meituanSkuId: "MT-41,MT-42", productName: "正确商品", shop },
    { id: "deleted", sku: "C13", meituanSkuId: "MT-42", deletedAt: new Date(), productName: "已删除商品", shop },
  ];
  order.items = [
    { id: "only-code", productNo: "A12", productName: "未配置", quantity: 1, rawPayload: {} },
    { id: "valid", productNo: "A12+A13", platformSkuId: "MT-42", productName: "正确商品", quantity: 1, rawPayload: {} },
    { id: "unknown", productNo: "A12", platformSkuId: "MT-43", productName: "未配置", quantity: 1, rawPayload: {} },
  ];
  const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1"));
  expect(response.status).toBe(200);
  const [onlyCode, valid, unknown] = (await response.json()).items[0].items;
  expect(onlyCode.matchedProduct).toBeNull();
  expect(valid.matchedProduct).toMatchObject({ id: "correct" });
  expect(unknown.matchedProduct).toBeNull();
});

test("本单替代品优先展示，其他订单仍走平台商品匹配", async () => {
  const shop = { id: "shop-1", name: "南山店" };
  const orderImage = "https://example.com/ordered.jpg";
  order.platform = "美团";
  order.rawPayload = { systemMeta: { resolvedShop: shop } };
  shopProducts = [
    { id: "original", sku: "S001", meituanSkuId: "123456789012", productName: "原商品", shop },
    { id: "replacement", sku: "S002", productName: "替代品", shop },
    { id: "accessory", sku: "S003", productName: "礼袋", shop },
  ];
  order.items = [
    { id: "replaced", productName: "原商品", productNo: "S001", platformSkuId: "123456789012", quantity: 3, rawPayload: {
      thumb: orderImage,
      manualMatchedProduct: { id: "replacement", shopProductId: "replacement", sourceType: "shopProduct", name: "替代品", quantity: 1,
        orderOnlyReplacement: true, isBundle: true, bundleItems: [{ id: "accessory", shopProductId: "accessory", name: "礼袋", quantity: 2 }] },
    } },
    { id: "normal", productName: "原商品", productNo: "S001", platformSkuId: "123456789012", quantity: 1, rawPayload: {} },
  ];
  const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1"));
  expect(response.status).toBe(200);
  const [replaced, normal] = (await response.json()).items[0].items;
  expect(replaced).toMatchObject({ productName: "原商品", thumb: orderImage, platformImage: orderImage,
    matchedProduct: { id: "replacement", quantity: 1, orderOnlyReplacement: true } });
  expect(replaced.displayItems).toEqual([
    expect.objectContaining({ name: "替代品", quantity: 1 }),
    expect.objectContaining({ name: "礼袋", quantity: 2 }),
  ]);
  expect(normal.matchedProduct).toMatchObject({ id: "original", matchMethod: "id" });
});

test("排行榜直接复用今日看板纯利润汇总，并将分转换为元", async () => {
  const dashboard = await GET(new NextRequest("http://localhost/api/orders?userId=member-1&_metrics=1&startDate=2026-10-15&endDate=2026-10-15"));
  expect(dashboard.status).toBe(200);
  const dashboardData = await dashboard.json();
  const response = await GET(new NextRequest("http://localhost/api/orders?_leaderboard=1&userId=member-1&startDate=2026-10-15&endDate=2026-10-15"));
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data).toEqual({ eligible: true, pureProfit: 1002.75 });
  expect(data.pureProfit).toBe(dashboardData.summary.pureProfit / 100);
});

test("仅利润排行榜权限即可读榜单，且不返回订单、成本或触发自动完成", async () => {
  viewer = { id: "viewer", role: "USER", permissions: { "members:orders:leaderboard": true } };
  const response = await GET(new NextRequest("http://localhost/api/orders?_leaderboard=1&userId=member-1"));
  expect(await response.json()).toEqual({ eligible: true, pureProfit: 1002.75 });
  expect(autoCompleteCalls).toBe(0);
});

test.each([
  [{ "members:orders:leaderboard": true }, false],
  [{ "members:orders:leaderboard": true, "members:orders:today": true, "members:orders:trend": true }, false],
  [{ "members:orders:leaderboard": true, "members:orders:all": true }, true],
  [{ all: true, "members:orders:all": false }, false],
])("排行榜日期范围服从麦芽田全部订单权限 %j", async (permissions, canSelectRange) => {
  viewer = { id: "viewer", role: "USER", permissions };
  for (const dateQuery of ["&startDate=2026-10-01&endDate=2026-10-15", ""]) {
    orderQueries = [];
    const response = await GET(new NextRequest(`http://localhost/api/orders?_leaderboard=1&userId=member-1${dateQuery}`));
    expect(response.status).toBe(200);
    expect(orderQueries.length).toBeGreaterThan(0);
    const findOrderTime = (where) => where.orderTime || where.AND?.map(findOrderTime).find(Boolean);
    for (const query of orderQueries) {
      if (canSelectRange && !dateQuery) {
        expect(findOrderTime(query.where)).toBeUndefined();
      } else {
        const start = canSelectRange ? "2026-10-01" : formatLocalDate(new Date());
        const end = canSelectRange ? "2026-10-15" : start;
        expect(findOrderTime(query.where)).toEqual({
          gte: parseAsShanghaiTime(start),
          lte: parseAsShanghaiTime(`${end} 23:59:59.999`),
        });
      }
    }
  }
});

test("旧权限和三个麦芽田页面权限无法访问排行榜接口", async () => {
  viewer = { id: "viewer", role: "USER", permissions: {
    "members:manage": true,
    "members:orders": true,
    "members:orders:today": true,
    "members:orders:all": true,
    "members:orders:trend": true,
  } };
  const response = await GET(new NextRequest("http://localhost/api/orders?_leaderboard=1&userId=member-1"));
  expect(response.status).toBe(403);
  expect(orderReads).toBe(0);
});

test("凭证无效的成员不参与排名且无需读取订单", async () => {
  cookieValid = false;
  const response = await GET(new NextRequest("http://localhost/api/orders?_leaderboard=1&userId=member-1"));
  expect(await response.json()).toEqual({ eligible: false, status: "invalid" });
  expect(orderReads).toBe(0);
});

test("真实订单查询在刷单退库修复后归回刷单，清除虚假退款且不再显示已出库", async () => {
  order.platform = "美团";
  order.rawPayload = { systemMeta: { mainSystemSelfDelivery: { triggered: true, manuallyMarked: true }, autoOutbound: { status: "skipped", error: "brush-order-no-auto-outbound" } } };
  outbounds = [{ id: "out-1", status: "Returned", note: buildOutboundReturnMetaNote("平台单号: TEST-PROFIT", [{
    id: "return-1", createdAt: "2026-10-15T10:23:50Z", reason: "售后退货", refundAmount: 1002.75, extraExpense: 0, returnedCost: 42.2,
    items: [{ outboundOrderItemId: "item-1", quantity: 1 }],
  }], "Returned"), items: [{ id: "item-1", quantity: 1, productId: null, shopProductId: null, costSnapshot: null }] }];
  const read = async () => {
    const response = await GET(new NextRequest("http://localhost/api/orders?userId=member-1&startDate=2026-10-15&endDate=2026-10-15"));
    expect(response.status).toBe(200);
    return (await response.json()).items[0];
  };
  const before = await read();
  expect(before.refundAmount).toBe(100275);
  expect(getOrderGroup(before, true)).toBe("closed");
  outbounds[0].note = repairBrushInventoryReturnNote(outbounds[0].note, "Returned");
  const after = await read();
  expect(after.refundAmount).toBe(0);
  expect(after.status).toBe("已完成");
  expect(after.hasOutbound).toBe(false);
  expect(getOrderGroup(after, true)).toBe("brush");
});
