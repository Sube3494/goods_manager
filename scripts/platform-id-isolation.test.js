import { test, expect, mock } from "bun:test";

const writes = [];
const shopProductQueries = [];
const bindingWrites = [];
const importedSkuRows = [
  { batchId: "current-file", meituanSkuId: "55490618065", meituanSpuId: "55490618065" },
  { batchId: "older-file", meituanSkuId: "50686362064", meituanSpuId: "50686362064" },
];
mock.module("../src/lib/auth", () => ({ getAuthorizedUser: async () => ({ id: "user" }) }));
mock.module("../src/lib/catalogPrisma", () => ({ default: {
  shopProduct: { findFirst: async () => ({ id: "shop-product", shopId: "shop-a", shop: { userId: "user" } }) },
  $transaction: async (run) => run({
    meituanImportItem: {
      findMany: async ({ where }) => importedSkuRows.filter((row) =>
        row.batchId === where.batchId && where.meituanSkuId.in.includes(row.meituanSkuId)
      ),
      updateMany: async ({ where }) => bindingWrites.push(where),
    },
    shopProduct: {
      findUniqueOrThrow: async () => ({ meituanSkuId: "50686362064" }),
      findMany: async () => [],
      update: async ({ data }) => data,
    },
  }),
} }));
const fixtures = [
  {
    id: "local", meituanSkuId: "100,101", jdSkuId: "200", doudianSkuId: "300",
    product: {
      name: "玩具", sku: "B07", image: null, specs: {},
      meituanSkuMappings: [{ id: "old", meituanSkuId: "999", createdAt: new Date() }],
    },
  },
  {
    id: "empty", meituanSkuId: null, jdSkuId: null,
    product: {
      name: "礼盒", sku: "B08", image: null, specs: {},
      meituanSkuMappings: [{ id: "legacy", meituanSkuId: "888", createdAt: new Date() }],
    },
  },
];
const candidates = [{
  id: "candidate", meituanSkuId: "123", name: "独立香薰", status: "UNBOUND", barcode: "1234567890123",
}];
mock.module("../src/lib/prisma", () => ({ default: {
  shopProduct: { findMany: async (query) => {
    shopProductQueries.push(query);
    return fixtures;
  } },
  meituanImportItem: { findMany: async ({ where }) => candidates.filter(
    (candidate) => !where.batchId || candidate.batchId === where.batchId
  ) },
} }));
mock.module("../src/lib/storage", () => ({ getStorageStrategy: async () => ({ resolveUrl: (url) => url }) }));

const { MeituanMappingService } = await import("../src/services/meituanMappingService");
const { replaceProductMeituanSkuMappings } = await import("../src/lib/productMeituanSku");
const { PATCH: patchPlatformId } = await import("../src/app/api/shop-products/[id]/platform-id/route");

test("店铺工作台仅使用当前店铺 ID，空字段不回退到主商品历史映射", async () => {
  const result = await MeituanMappingService.getShopProductsWithMeituanMapping({ userId: "user", shopId: "shop-a" });
  expect(result.items[0].meituanSkuMappings.map((mapping) => mapping.meituanSkuId)).toEqual(["100", "101"]);
  expect(result.items[1].meituanSkuMappings).toEqual([]);
  expect(result.statusCounts).toEqual({ TOTAL: 2, UNBOUND: 1, BOUND: 1, HAS_SUGGESTION: 0 });
});

test("已配对和推荐只使用当前文件的真实商品 ID", async () => {
  candidates.push(
    { id: "old", batchId: "old-file", meituanSkuId: "100", name: "玩具", status: "BOUND" },
    { id: "new", batchId: "new-file", meituanSkuId: "222", name: "玩具", status: "UNMATCHED" },
    { id: "placeholder", batchId: "new-file", meituanSkuId: "mt_auto_2_abcde", name: "礼盒", status: "UNMATCHED" },
  );
  try {
    const query = (batchId) => MeituanMappingService.getShopProductsWithMeituanMapping({
      userId: "user", shopId: "shop-a", batchId,
    });
    const oldFile = await query("old-file");
    expect(oldFile.items[0].meituanSkuMappings.map((mapping) => mapping.meituanSkuId)).toEqual(["100"]);
    const newFile = await query("new-file");
    expect(newFile.items[0]).toMatchObject({
      isBound: false, meituanSkuId: null, meituanSkuMappings: [],
      suggestedMeituanItem: { meituanSkuId: "222" },
    });
    expect(newFile.items[1].suggestedMeituanItem).toBeNull();
    expect(newFile.statusCounts.BOUND).toBe(0);
  } finally {
    candidates.splice(-3);
  }
});

test("配对保存拒绝其他文件的 ID，只更新所选文件明细", async () => {
  const patch = (value, batchId) => patchPlatformId(new Request("http://localhost/platform-id", {
    method: "PATCH",
    body: JSON.stringify({ platform: "meituan", operation: "append", value, batchId }),
  }), { params: Promise.resolve({ id: "shop-product" }) });
  expect((await patch("55490618065")).status).toBe(400);
  expect((await patch("55490618065", ["current-file", "older-file"])).status).toBe(400);
  expect((await patch("55490618065,50686362064", "current-file")).status).toBe(400);
  expect((await patch("50686362064", "current-file")).status).toBe(400);
  expect(bindingWrites).toHaveLength(0);

  const response = await patch("55490618065", "current-file");
  expect(response.status).toBe(200);
  expect((await response.json()).item.meituanSkuId).toBe("50686362064,55490618065");
  expect(bindingWrites).toEqual([expect.objectContaining({
    batchId: "current-file", meituanSkuId: { in: ["55490618065"] },
  })]);
});

test("平台统计在分页前计算，抖店字段独立于美团", async () => {
  const result = await MeituanMappingService.getShopProductsWithMeituanMapping({ userId: "user", shopId: "shop-a", platform: "doudian", status: "BOUND", pageSize: 1 });
  expect(result.items[0].doudianSkuId).toBe("300");
  expect(result.total).toBe(1);
  expect(result.statusCounts.TOTAL).toBe(2);
  expect(result.statusCounts.BOUND).toBe(1);
});

test("配对搜索按实际显示的店铺名称和店内码匹配，隐藏的主库名称不会误命中", async () => {
  const originalName = fixtures[0].product.name;
  const [firstShop, secondShop] = fixtures;
  try {
    firstShop.product.name = "玉兰旧主库名称";
    fixtures[0] = { ...firstShop, productName: "红茶礼盒", sku: "N100" };
    fixtures[1] = { ...secondShop, productName: "玉兰香薰礼盒", sku: "N564" };
    for (const search of ["玉兰", " n564 ", "yulan", "YL"]) {
      const result = await MeituanMappingService.getShopProductsWithMeituanMapping({
        userId: "user", shopId: "shop-a", search, pageSize: 1,
      });
      expect(result.items.map(item => item.id)).toEqual(["empty"]);
      expect(result.total).toBe(1);
      expect(result.statusCounts).toEqual({ TOTAL: 1, UNBOUND: 1, BOUND: 0, HAS_SUGGESTION: 0 });
    }
    const hiddenSku = await MeituanMappingService.getShopProductsWithMeituanMapping({
      userId: "user", shopId: "shop-a", search: "B07",
    });
    expect(hiddenSku.total).toBe(0);
    const bound = await MeituanMappingService.getShopProductsWithMeituanMapping({
      userId: "user", shopId: "shop-a", search: "玉兰", status: "BOUND",
    });
    expect(bound.total).toBe(0);
  } finally {
    firstShop.product.name = originalName;
    fixtures[0] = firstShop;
    fixtures[1] = secondShop;
  }
});

test("搜索支持当前平台 ID、空搜索和没有独立名称时的主库回退", async () => {
  const query = (search, platform = "meituan") => MeituanMappingService.getShopProductsWithMeituanMapping({
    userId: "user", shopId: "shop-a", search, platform,
  });
  expect((await query("玩具")).items.map(item => item.id)).toEqual(["local"]);
  expect((await query("200", "jd")).total).toBe(1);
  expect((await query("200", "meituan")).total).toBe(0);
  expect((await query("   ")).total).toBe(2);
  expect((await query("不存在的商品")).total).toBe(0);
});

test("跨店复制的独立商品计入目标店铺，参与推荐并使用店铺商品 ID 配对", async () => {
  fixtures.push({
    id: "imported", product: null, productName: "跨店导入香薰", sku: "N565",
    categoryName: "香薰", specs: { barcode: "1234567890123" },
  });
  try {
    const result = await MeituanMappingService.getShopProductsWithMeituanMapping({
      userId: "user", shopId: "shop-a", status: "HAS_SUGGESTION",
    });
    expect(shopProductQueries.at(-1).where).toEqual({
      deletedAt: null,
      shop: { userId: "user" },
      shopId: "shop-a",
      OR: [
        { productId: null },
        { product: { library: { authorizedUsers: { some: { id: "user" } } } } },
      ],
    });
    expect(result.statusCounts).toEqual({ TOTAL: 3, UNBOUND: 2, BOUND: 1, HAS_SUGGESTION: 1 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "imported", shopProductId: "imported", name: "跨店导入香薰", shopSku: "N565",
      category: { name: "香薰" }, meituanSkuMappings: [], isBound: false,
      suggestedMeituanItem: { id: "candidate", reason: "条形码完全相同" },
    });
  } finally {
    fixtures.pop();
  }
});

test("替换或清空美团映射仅更新美团导入池，其他平台同号 ID 不受影响", async () => {
  const tx = {
    productMeituanSku: { deleteMany: async () => {}, createMany: async () => {} },
    meituanImportItem: { updateMany: async (query) => { writes.push(query); } },
  };
  await replaceProductMeituanSkuMappings(tx, "product-1", "user", ["100"]);
  await replaceProductMeituanSkuMappings(tx, "product-1", "user", []);
  expect(writes.length).toBe(3);
  for (const query of writes) expect(query.where.platform).toBe("meituan");
});
