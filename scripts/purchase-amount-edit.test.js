import { beforeEach, expect, mock, test } from "bun:test";

let purchase;
let snapshots;
let allowed;
const itemWrites = [];
const tx = {
  purchaseOrder: {
    findFirst: async () => structuredClone(purchase),
    findUnique: async () => structuredClone(purchase),
    update: async ({ data }) => { Object.assign(purchase, data); return purchase; },
  },
  purchaseOrderItem: {
    update: async ({ where, data }) => {
      itemWrites.push(data);
      Object.assign(purchase.items.find((item) => item.id === where.id), data);
    },
  },
  outboundOrderItem: {
    findMany: async () => snapshots,
    update: async ({ where, data }) => Object.assign(snapshots.find((item) => item.id === where.id), data),
  },
  // No inventory mutation methods: a regression into receipt/replacement must fail.
};
mock.module("../src/lib/prisma", () => ({ default: { $transaction: (run) => run(tx) } }));
mock.module("../src/lib/auth", () => ({ getFreshSession: async () => ({ id: "owner" }) }));
mock.module("../src/lib/permissions", () => ({ hasPermission: () => allowed }));
mock.module("../src/app/api/purchases/route", () => ({ resolvePurchaseOrderResponse: async (value) => value }));
const { PUT } = await import("../src/app/api/purchases/[id]/route");
const update = (body) => PUT(new Request("http://localhost/api/purchases/PO-1", {
  method: "PUT", body: JSON.stringify({ costBackfill: true, ...body }),
}), { params: Promise.resolve({ id: "PO-1" }) });

beforeEach(() => {
  allowed = true;
  itemWrites.length = 0;
  purchase = {
    id: "PO-1", userId: "owner", type: "Purchase", status: "Received",
    shippingFees: 0, extraFees: 0, discountAmount: 0, totalAmount: 100,
    items: [
      { id: "item-1", productId: null, shopProductId: "product-1", quantity: 2, remainingQuantity: 1, costPrice: 10 },
      { id: "item-2", productId: null, shopProductId: "product-2", quantity: 4, remainingQuantity: 4, costPrice: 20 },
    ],
  };
  snapshots = [{ id: "outbound-1", costSnapshot: {
    quantity: 1, totalCost: 10, averageUnitCost: 10,
    batches: [{ purchaseOrderItemId: "item-1", quantity: 1, unitCost: 10, totalCost: 10 }],
  } }];
});

test("普通详情修改单价和费用会重算金额及已售成本，并保留库存和批次 ID", async () => {
  const items = structuredClone(purchase.items);
  items[0].costPrice = 20;
  const response = await update({ items, shippingFees: 24, extraFees: 12, discountAmount: 6 });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    status: "Received", totalAmount: 150, shippingFees: 24, extraFees: 12, discountAmount: 6,
    items: [
      { id: "item-1", quantity: 2, remainingQuantity: 1, costPrice: 20 },
      { id: "item-2", quantity: 4, remainingQuantity: 4, costPrice: 20 },
    ],
  });
  expect(itemWrites).toEqual([{ costPrice: 20 }]);
  expect(snapshots[0].costSnapshot).toMatchObject({ totalCost: 26, averageUnitCost: 26 });
});

test("仅修改折扣不抵扣出库成本，费用可以清零", async () => {
  purchase.shippingFees = 10;
  const response = await update({ items: purchase.items, shippingFees: 0, extraFees: 0, discountAmount: 8 });
  expect(response.status).toBe(200);
  expect(purchase.totalAmount).toBe(92);
  expect(itemWrites).toEqual([]);
  expect(snapshots[0].costSnapshot.averageUnitCost).toBe(10);
});

test("金额编辑不能修改数量、替换商品或移除明细", async () => {
  for (const items of [
    purchase.items.map((item, index) => index === 0 ? { ...item, quantity: 3 } : item),
    purchase.items.map((item, index) => index === 0 ? { ...item, shopProductId: "other-product" } : item),
    purchase.items.slice(1),
  ]) {
    expect((await update({ items })).status).not.toBe(200);
  }
  expect(itemWrites).toEqual([]);
  expect(purchase.totalAmount).toBe(100);
});

test("无采购编辑权限时不能保存金额", async () => {
  allowed = false;
  expect((await update({ items: purchase.items, shippingFees: 20 })).status).toBe(403);
  expect(itemWrites).toEqual([]);
  expect(purchase.shippingFees).toBe(0);
});
