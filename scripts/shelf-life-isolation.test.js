import { beforeEach, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";

let user;
let batches;
let writes;
let orderItems;

// Evaluate Prisma predicates against shared-product fixtures rather than merely
// asserting that a particular query object was constructed.
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") return value.some((condition) => matches(row, condition));
    if (key === "AND") return value.every((condition) => matches(row, condition));
    const actual = row?.[key] ?? null;
    if (value === null) return actual === null;
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("not" in value) return actual !== value.not;
      if ("gt" in value) return actual > value.gt;
      return actual !== null && matches(actual, value);
    }
    return actual === value;
  });
}
const db = {
  productBatch: {
    findMany: async ({ where }) => batches.filter((row) => matches(row, where)),
    count: async ({ where }) => batches.filter((row) => matches(row, where)).length,
    findFirst: async ({ where }) => batches.find((row) => matches(row, where)) || null,
    update: async ({ where, data }) => {
      writes.push({ id: where.id, ...data });
      const row = batches.find((item) => item.id === where.id);
      Object.assign(row, data);
      return row;
    },
    create: async ({ data }) => { writes.push(data); return data; },
  },
  purchaseOrderItem: { findUnique: async ({ where }) => orderItems[where.id] || null },
  shopProduct: { findFirst: async ({ where }) => {
    const product = batches.find((row) => row.shopProductId === where.id)?.shopProduct;
    return product && matches(product, where) ? product : null;
  } },
};
db.$transaction = (run) => run(db);
mock.module("../src/lib/prisma", () => ({ default: db }));
mock.module("../src/lib/auth", () => ({ getAuthorizedUser: async () => user }));
mock.module("../src/lib/storage", () => ({ getStorageStrategy: async () => ({ resolveUrl: (value) => value }) }));
const { GET, POST, PUT } = await import("../src/app/api/shelf-life/batches/route");
const { GET: stats } = await import("../src/app/api/shelf-life/stats/route");

function batch(id, shopOwner, batchOwner = "viewer") {
  return {
    id, userId: batchOwner, shopProductId: shopOwner ? `${id}-product` : null,
    productId: "shared-catalog", product: { userId: "viewer", deletedAt: null, name: "共享模板" },
    shopProduct: shopOwner ? {
      id: `${id}-product`, shopId: `${shopOwner}-shop`, deletedAt: null,
      productName: id, costPrice: 10, isShelfLife: true, shelfLifeDays: 180,
      shop: { userId: shopOwner, name: `${shopOwner}店` },
    } : null,
    quantity: 5, remainingStock: 5, productionDate: null, expirationDate: new Date("2099-01-01"),
    purchaseOrderItemId: null, purchaseOrderItem: null,
  };
}
const request = (method, body) => new NextRequest("http://localhost/api/shelf-life/batches", {
  method, body: JSON.stringify(body),
});

beforeEach(() => {
  user = { id: "viewer", role: "USER" };
  writes = [];
  orderItems = {};
  batches = [
    batch("own-store", "viewer"),
    batch("own-store-other-creator", "viewer", "other"),
    batch("foreign-shared-template", "other", "other"),
    batch("foreign-own-creator", "other", "viewer"),
    batch("own-standalone", null),
    batch("foreign-standalone", null, "other"),
    batch("legacy-catalog", null, null),
    { ...batch("legacy-purchase", null, null), purchaseOrderItemId: "legacy-item", purchaseOrderItem: {
      quantity: 5, remainingQuantity: 5, purchaseOrder: { userId: "viewer", status: "Received" },
    } },
    { ...batch("foreign-legacy-purchase", null, null), purchaseOrderItemId: "foreign-item", purchaseOrderItem: {
      quantity: 5, remainingQuantity: 5, purchaseOrder: { userId: "other", status: "Received" },
    } },
  ];
});

test("列表、总数和统计对普通用户及超管都只返回当前账号批次", async () => {
  for (const role of ["USER", "SUPER_ADMIN"]) {
    user.role = role;
    const response = await GET(new NextRequest("http://localhost/api/shelf-life/batches"));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.items.map((item) => item.id)).toEqual([
      "own-store", "own-store-other-creator", "own-standalone", "legacy-catalog", "legacy-purchase",
    ]);
    expect(data.total).toBe(5);
    expect((await (await stats()).json()).summary.safe).toEqual({ count: 5, value: 100 });
  }
});

test("直接传其他账号的店铺 ID 也无法读取其批次", async () => {
  user.role = "SUPER_ADMIN";
  const response = await GET(new NextRequest("http://localhost/api/shelf-life/batches?shopId=other-shop"));
  expect(await response.json()).toMatchObject({ items: [], total: 0 });
});

test("读取时余量校准不修改共享模板下其他账号的批次", async () => {
  for (const id of ["own-store", "foreign-shared-template", "foreign-own-creator"]) {
    const row = batches.find((item) => item.id === id);
    row.purchaseOrderItemId = `${id}-item`;
    row.purchaseOrderItem = { quantity: 5, remainingQuantity: 2, purchaseOrder: { userId: row.shopProduct.shop.userId, status: "Received" } };
  }
  await GET(new NextRequest("http://localhost/api/shelf-life/batches"));
  expect(writes).toEqual([{ id: "own-store", remainingStock: 2 }]);
  expect(batches.find((row) => row.id === "foreign-own-creator").remainingStock).toBe(5);
});

test("普通用户和超管均不能核销其他店铺或其他账号的独立批次", async () => {
  for (const role of ["USER", "SUPER_ADMIN"]) {
    user.role = role;
    for (const id of ["foreign-shared-template", "foreign-own-creator", "foreign-standalone", "foreign-legacy-purchase"]) {
      expect((await PUT(request("PUT", { id, remainingStock: 0 }))).status).toBe(404);
    }
  }
  expect(writes).toEqual([]);
});

test("可以正常调整自己店铺及自己独立批次的备注", async () => {
  for (const id of ["own-store", "own-standalone"]) {
    expect((await PUT(request("PUT", { id, remark: "核对完成" }))).status).toBe(200);
  }
  expect(writes).toEqual([
    { id: "own-store", remark: "核对完成" }, { id: "own-standalone", remark: "核对完成" },
  ]);
});

test("超管不能通过手动补录或采购明细补录其他账号店铺", async () => {
  user.role = "SUPER_ADMIN";
  orderItems.foreign = { purchaseOrder: { userId: "other" } };
  orderItems.mismatched = { purchaseOrder: { userId: "viewer" }, shopProductId: "foreign-shared-template-product" };
  for (const purchaseOrderItemId of ["foreign", "mismatched"]) {
    expect((await POST(request("POST", { purchaseOrderItemId, productionDate: "2026-11-01" }))).status).toBe(404);
  }
  expect((await POST(request("POST", {
    shopProductId: "foreign-shared-template-product", quantity: 1, productionDate: "2026-11-01",
  }))).status).toBe(400);
  expect(writes).toEqual([]);
});
