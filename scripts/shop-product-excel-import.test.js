import { beforeEach, expect, mock, test } from "bun:test";
import { Prisma } from "../prisma/generated-client";

let shopProducts;
let catalogProducts;

function matches(record, { OR, ...fields }) {
  return Object.entries(fields).every(([key, value]) => record[key] === value)
    && (!OR || OR.some((condition) => matches(record, condition)));
}

mock.module("../src/lib/auth", () => ({
  getAuthorizedUser: async () => ({ id: "owner", role: "USER" }),
}));
mock.module("../src/lib/storage", () => ({
  getStorageStrategy: async () => ({ stripUrl: (url) => url }),
}));
mock.module("../src/lib/prisma", () => ({
  default: {
    shop: { findFirst: async () => ({ userId: "owner", libraryId: "library" }) },
    async $transaction(run) {
      const nextCatalog = structuredClone(catalogProducts);
      const nextShopProducts = structuredClone(shopProducts);
      const result = await run({
        category: { upsert: async ({ create }) => ({ id: "category", name: create.name }) },
        supplier: { findFirst: async ({ where }) => ({ id: "shop-supplier", name: where.name }) },
        product: {
          findFirst: async ({ where }) => nextCatalog.find((product) => matches(product, where)),
        },
        shopProduct: {
          findFirst: async ({ where }) => nextShopProducts.find((product) => matches(product, where)),
          create: async ({ data }) => {
            if (nextShopProducts.some((product) => product.shopId === data.shopId && data.jdSkuId && product.jdSkuId === data.jdSkuId)) {
              throw new Prisma.PrismaClientKnownRequestError("Unique key", {
                code: "P2002", clientVersion: "test", meta: { target: ["shopId", "jdSkuId"] },
              });
            }
            nextShopProducts.push({ id: `shop-${nextShopProducts.length}`, deletedAt: null, ...data });
          },
        },
      });
      catalogProducts = nextCatalog;
      shopProducts = nextShopProducts;
      return result;
    },
  },
}));

const { POST } = await import("../src/app/api/shops/[id]/products/import/route");

async function importRows(rows) {
  const response = await POST(new Request("http://localhost", {
    method: "POST",
    body: JSON.stringify({ rows }),
  }), { params: Promise.resolve({ id: "target" }) });
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(() => {
  catalogProducts = [{
    id: "catalog", sku: "B115", name: "主库名称", isPublic: true, isShopOnly: false, deletedAt: null,
    category: { name: "主库分类" }, supplier: { name: "主库供应商" }, costPrice: 12,
    image: "catalog.jpg", remark: "主库备注", specs: { size: "L" },
  }];
  shopProducts = [{
    id: "existing", shopId: "target", sku: "A100", productName: "店内名称",
    productId: "catalog", deletedAt: null, stock: 8, jdSkuId: "JD-EXISTING",
  }];
});

test("同店内码、同店内名称和同主库商品均跳过，店铺商品资料保持原值", async () => {
  const before = structuredClone(shopProducts);
  expect(await importRows([
    { "SKU/店内码": "A100", "*商品名称": "表格新名称" },
    { "SKU/店内码": "NEW", "*商品名称": "店内名称" },
    { "SKU/店内码": "B115", "*商品名称": "主库名称" },
  ])).toEqual({
    success: 0, skipped: 3, failed: 0, errors: [],
  });
  expect(shopProducts).toEqual(before);
  expect(catalogProducts).toHaveLength(1);
});

test("匹配主库时使用主库资料，重复行跳过且表格平台 ID 不覆盖主库配对", async () => {
  shopProducts = [];
  const row = {
    "SKU/店内码": "B115", "*商品名称": "表格名称", 分类: "表格分类", 供应商: "表格供应商",
    进货单价: 89, 主图: "sheet.jpg", 备注: "表格备注", "商品ID": "987654321",
  };
  expect(await importRows([row, row])).toEqual({ success: 1, skipped: 1, failed: 0, errors: [] });
  expect(catalogProducts).toHaveLength(1);
  expect(shopProducts[0]).toMatchObject({
    productId: "catalog", sku: "B115", productName: "主库名称", categoryName: "主库分类",
    supplierId: "shop-supplier", costPrice: 12, remark: "主库备注", specs: { size: "L" }, stock: 0,
  });
  expect(shopProducts[0]).not.toHaveProperty("productImage");
});

test("平台 ID 冲突时回滚该行，继续导入后续商品", async () => {
  const result = await importRows([
    { "SKU/店内码": "NEW", "*商品名称": "冲突商品", "JD SKU ID": "JD-EXISTING" },
    { "*商品名称": "正常商品" },
  ]);
  expect(result).toEqual({
    success: 1, skipped: 0, failed: 1, errors: ["第 1 条数据：京东 SKU ID 已被店内其他商品使用"],
  });
  expect(catalogProducts.map((product) => product.name)).toEqual(["主库名称"]);
  expect(shopProducts[1]).toMatchObject({ productName: "正常商品", stock: 0 });
});

test("未匹配到公开主库商品时只写入目标店铺，保留主图和平台 ID", async () => {
  catalogProducts.push({
    id: "shop-only", sku: "SHOP-001", name: "其他店铺自建商品",
    isPublic: true, isShopOnly: true, deletedAt: null,
  });
  const catalogBefore = structuredClone(catalogProducts);
  const row = {
    "SKU/店内码": "SHOP-001", "*商品名称": "导入商品", 分类: "店铺分类", 供应商: "店铺供应商",
    进货单价: 19.9, 主图: "shop.jpg", 备注: "店铺备注",
    "JD SKU ID": "JD1，JD2", "美团商品 ID": "MT1、MT2",
  };

  expect(await importRows([row, row])).toEqual({ success: 1, skipped: 1, failed: 0, errors: [] });
  expect(catalogProducts).toEqual(catalogBefore);
  expect(shopProducts[1]).toMatchObject({
    shopId: "target", productId: null, sourceProductId: null, sku: "SHOP-001",
    productName: "导入商品", categoryName: "店铺分类", supplierId: "shop-supplier",
    productImage: "shop.jpg", costPrice: 19.9, remark: "店铺备注", stock: 0,
    jdSkuId: "JD1,JD2", meituanSkuId: "MT1,MT2",
  });
});

test("同主库关联或店内码被删除记录占用时跳过，保留历史记录", async () => {
  shopProducts[0].deletedAt = new Date();
  expect(await importRows([
    { "*商品名称": "主库名称" },
    { "*商品名称": "表格名称", "SKU/店内码": "A100" },
  ])).toEqual({
    success: 0, skipped: 2, failed: 0, errors: [],
  });
  expect(shopProducts).toHaveLength(1);
  expect(shopProducts[0].deletedAt).toBeInstanceOf(Date);
});
