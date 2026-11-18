import { beforeEach, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { importedProductId } from "../src/lib/shopProductOrigin";

let items;
let products;
let created;
const db = {
  shop: { findFirst: async () => ({ id: "B", name: "B店", userId: "owner", libraryId: "library" }) },
  product: { findMany: async () => products },
  category: { findMany: async () => [] },
  shopProduct: {
    findMany: async ({ where }) => items.filter((item) =>
      (!where.shopId || item.shopId === where.shopId)
      && (!where.shop || item.owner === where.shop.userId)
      && (!where.sku || where.sku.in.includes(item.sku))),
    createMany: async ({ data }) => { created.push(...data); return { count: data.length }; },
  },
};
mock.module("../src/lib/auth", () => ({ getAuthorizedUser: async () => ({ id: "owner", role: "USER" }) }));
mock.module("../src/lib/prisma", () => ({ default: db }));
mock.module("../src/lib/catalogPrisma", () => ({ default: db }));
mock.module("../src/lib/storage", () => ({ getStorageStrategy: async () => ({}) }));
const { GET, POST } = await import("../src/app/api/shops/[id]/products/route");
const context = { params: Promise.resolve({ id: "B" }) };
const templateIds = async () => {
  const response = await GET(new NextRequest("http://localhost/api/shops/B/products?templateIdsOnly=true"), context);
  expect(response.status).toBe(200);
  return (await response.json()).ids;
};
const copy = async () => {
  const response = await POST(new Request("http://localhost/api/shops/B/products", {
    method: "POST", body: JSON.stringify({ productIds: ["catalog"] }),
  }), context);
  expect(response.status).toBe(200);
  return response.json();
};

beforeEach(() => {
  items = [];
  products = [{ id: "catalog", sku: null, name: "商品", libraryId: "library", isPublic: true }];
  created = [];
});

test("跨店导入保留的来源同时用于主库选择器和复制接口排重", async () => {
  items = [{ id: "imported", shopId: "B", productId: null, sourceProductId: "catalog", sku: "changed" }];
  expect(await templateIds()).toEqual(["catalog"]);
  expect(await copy()).toMatchObject({ count: 0, skipped: 1 });
  expect(created).toEqual([]);
});

test("旧版 A→B 导入丢失来源且店内码已改，仍可排除主库重复商品", async () => {
  items = [
    { id: "source", shopId: "A", owner: "owner", productId: "catalog", sourceProductId: null },
    { id: importedProductId("B", "source"), shopId: "B", owner: "owner", productId: null, sourceProductId: null, sku: "changed" },
  ];
  expect(await templateIds()).toEqual(["catalog"]);
  expect(await copy()).toMatchObject({ count: 0, skipped: 1 });
  expect(created).toEqual([]);
});

test("旧版 A→C→B 多次导入也能追溯到主库", async () => {
  const intermediate = importedProductId("C", "source");
  items = [
    { id: "source", shopId: "A", owner: "owner", productId: "catalog", sourceProductId: null },
    { id: intermediate, shopId: "C", owner: "owner", productId: null, sourceProductId: null },
    { id: importedProductId("B", intermediate), shopId: "B", owner: "owner", productId: null, sourceProductId: null },
  ];
  expect(await templateIds()).toEqual(["catalog"]);
  expect(await copy()).toMatchObject({ count: 0, skipped: 1 });
});

test("相同名称和店内码不能把无来源商品误判为同一主库商品", async () => {
  products[0].sku = "same";
  items = [{ id: "standalone", shopId: "B", owner: "owner", productId: null, sourceProductId: null, productName: "商品", sku: "same" }];
  expect(await templateIds()).toEqual([]);
  expect(await copy()).toMatchObject({ count: 1, skipped: 0 });
  expect(created[0]).toMatchObject({ productId: "catalog", sku: null });
});

test("旧来源只在同一账户内追溯，不读取其他账户商品身份", async () => {
  items = [
    { id: "source", shopId: "A", owner: "other", productId: "catalog", sourceProductId: null },
    { id: importedProductId("B", "source"), shopId: "B", owner: "owner", productId: null, sourceProductId: null },
  ];
  expect(await templateIds()).toEqual([]);
  expect(await copy()).toMatchObject({ count: 1, skipped: 0 });
});
