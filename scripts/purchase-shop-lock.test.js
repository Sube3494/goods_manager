import { beforeEach, expect, mock, test } from "bun:test";

let purchase;
let writes;
let inventorySyncs;
const tx = {
  purchaseOrder: {
    findFirst: async () => purchase,
    update: async ({ data }) => {
      writes.push(data);
      purchase = { ...purchase, ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) };
      return purchase;
    },
  },
  purchaseOrderItem: {
    findMany: async () => purchase.items,
    update: async ({ where, data }) => { writes.push({ itemId: where.id, ...data }); },
  },
  shopProduct: {
    findUnique: async ({ where }) => ({ id: where.id, shopId: "A", costPrice: 5 }),
    update: async ({ where, data }) => { writes.push({ shopProductId: where.id, ...data }); },
  },
};
mock.module("../src/lib/prisma", () => ({ default: { $transaction: (run) => run(tx) } }));
mock.module("../src/lib/auth", () => ({ getFreshSession: async () => ({ id: "owner" }) }));
mock.module("../src/lib/permissions", () => ({ hasPermission: () => true }));
mock.module("../src/app/api/purchases/route", () => ({ resolvePurchaseOrderResponse: async (value) => value }));
mock.module("../src/services/inventoryService", () => ({ InventoryService: {
  syncStockFromBatches: async (_tx, productId, shopProductId) => { inventorySyncs.push({ productId, shopProductId }); },
} }));
const { PUT } = await import("../src/app/api/purchases/[id]/route");
const update = (body) => PUT(new Request("http://localhost/api/purchases/PO-1", {
  method: "PUT", body: JSON.stringify(body),
}), { params: Promise.resolve({ id: "PO-1" }) });

beforeEach(() => {
  purchase = {
    id: "PO-1", userId: "owner", type: "Purchase", status: "Confirmed",
    shopName: "A店", shippingAddress: "A店地址",
    items: [{ id: "item-1", shopProductId: "A-product", productId: null, quantity: 3, costPrice: 5, remainingQuantity: null }],
  };
  writes = [];
  inventorySyncs = [];
});

test("已保存采购单在任何状态下都不能切换店铺，拒绝请求前不写库存", async () => {
  for (const status of ["Draft", "Confirmed", "Shipped", "Received"]) {
    purchase.status = status;
    const response = await update({ shopName: "B店", shippingAddress: "B店地址", status: "Received" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("新建采购单");
    expect(purchase.shopName).toBe("A店");
  }
  expect(writes).toEqual([]);
  expect(inventorySyncs).toEqual([]);
});

test("不能通过只改收货地址或清空店铺绕过锁定", async () => {
  for (const body of [{ shippingAddress: "B店地址" }, { shopName: "" }, { shopName: null }, { shippingAddress: null }]) {
    expect((await update(body)).status).toBe(409);
  }
  expect(writes).toEqual([]);
});

test("保持原店铺和地址可以正常更新物流", async () => {
  const trackingData = [{ trackingNumber: "express-1" }];
  const response = await update({ shopName: "A店", shippingAddress: "A店地址", trackingData, status: "Shipped" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ shopName: "A店", shippingAddress: "A店地址", trackingData, status: "Shipped" });
  expect(inventorySyncs).toEqual([]);
});

test("批量入库的仅状态请求仍按原店铺商品执行入库", async () => {
  const response = await update({ status: "Received" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "Received", shopName: "A店", shippingAddress: "A店地址" });
  expect(inventorySyncs).toEqual([{ productId: null, shopProductId: "A-product" }]);
  expect(writes).toContainEqual({ shopProductId: "A-product", costPrice: 5 });
});

test("历史空店铺和空地址不需要自动填成当前默认店铺即可更新", async () => {
  purchase.shopName = null;
  purchase.shippingAddress = null;
  expect((await update({ shopName: "", shippingAddress: "", status: "Shipped" })).status).toBe(200);
  expect((await update({ shopName: "B店" })).status).toBe(409);
});
