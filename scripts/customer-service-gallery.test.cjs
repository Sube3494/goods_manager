// Synthetic database/storage only. Never reads production data or contacts Maiyatian.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const Module = require("node:module");
const ts = require("typescript");
const sharp = require("sharp");
const { NextRequest } = require("next/server");
const root = path.resolve(__dirname, "..");
const cache = new Map();
let allowed = true;
let user = { id: "user-a", role: "USER" };
let imageFound = true;
let queries = [];
let imageBytes;
let originalReads = 0;
const stubs = {
  "@/lib/maiyatianImApi": {
    imApiContext: async () => ({ user, account: { id: "test-account" } }),
    imApiError: error => Response.json({ error: error.message }, { status: error.status || 500 }),
    imJson: data => Response.json(data),
    imPageNumber: value => value === null ? 1 : Number(value),
  },
  "@/lib/permissions": { hasPermission: () => allowed },
  "@/lib/catalogPrisma": {
    galleryItem: { findFirst: async query => { queries.push(query); return imageFound ? { url: "fixture.png" } : null; } },
    product: { findMany: async query => { queries.push(query); return []; }, count: async query => { queries.push(query); return 0; } },
    productLibrary: { findMany: async () => [] }, category: { findMany: async () => [] },
  },
  "@/lib/customerServiceGalleryFile": { readCustomerGalleryFile: async () => { originalReads++; return imageBytes; } },
  "@/lib/storage": { getStorageStrategy: async () => ({ resolveUrl: stored => stored.startsWith("/") ? stored : `/api/uploads/${stored}` }) },
  "@/lib/prisma": { systemSetting: { findUnique: async () => null } },
};
function load(relative) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = new Module(file, module); mod.filename = file; mod.paths = Module._nodeModulePaths(path.dirname(file));
  const normal = mod.require.bind(mod);
  mod.require = name => {
    const target = name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : name.startsWith(".") ? path.resolve(path.dirname(file), name) : null;
    const alias = target && `@/${path.relative(path.join(root, "src"), target).replaceAll(path.sep, "/")}`;
    if (stubs[name] || stubs[alias]) return stubs[name] || stubs[alias];
    return target ? load(path.relative(root, `${target}.ts`)) : normal(name);
  };
  cache.set(file, mod);
  mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: file }).outputText, file);
  return mod.exports;
}
const visibility = load("src/lib/customerServiceGallery.ts");
const route = load("src/app/api/customer-service/gallery/route.ts");
const files = load("src/lib/customerServiceGalleryFile.ts");
const request = query => new NextRequest(`http://localhost/api/customer-service/gallery?accountId=test&${query}`);

test("search keeps all product/library/media visibility predicates and excludes videos and deleted goods", async () => {
  queries = [];
  const result = await route.GET(request("query=礼盒&libraryId=lib&category=礼品"));
  assert.equal(result.status, 200);
  const and = queries[0].where.AND;
  assert.deepEqual(and[0], visibility.customerGalleryProductWhere(user));
  assert.equal(and[0].deletedAt, null);
  assert.equal(and[0].AND.length, 2);
  assert.equal(and[1].gallery.some.type, "image");
  assert.deepEqual(and[1].gallery.some.OR, [{ isPublic: true }, { userId: "user-a" }]);
  assert.ok(and.some(item => item.OR?.some(condition => condition.sku?.contains === "礼盒")));
  assert.ok(and.some(item => item.libraryId === "lib"));
  assert.ok(and.some(item => item.category?.name === "礼品"));
});

test("download permission is checked before listing or reading any album bytes", async () => {
  allowed = false; queries = []; originalReads = 0;
  assert.equal((await route.GET(request("query=test"))).status, 403);
  assert.equal((await route.GET(request("imageId=private-image"))).status, 403);
  assert.equal(queries.length, 0); assert.equal(originalReads, 0);
  allowed = true;
});

test("fetching a known image id still enforces both media and parent-product visibility", async () => {
  queries = []; imageFound = false; originalReads = 0;
  const result = await route.GET(request("imageId=other-user-secret"));
  assert.equal(result.status, 404); assert.equal(originalReads, 0);
  assert.deepEqual(queries[0].where.AND, [visibility.customerGalleryMediaWhere(user), { id: "other-user-secret", product: visibility.customerGalleryProductWhere(user) }]);
  imageFound = true;
});

test("superadmin bypasses owner scopes while still excluding deleted goods and videos", () => {
  assert.deepEqual(visibility.customerGalleryProductWhere({ ...user, role: "SUPER_ADMIN" }), { deletedAt: null });
  assert.deepEqual(visibility.customerGalleryMediaWhere({ ...user, role: "SUPER_ADMIN" }), { type: "image" });
});

test("preview uses a small derivative, originals stay full size, WebP is converted to a platform-supported format", async () => {
  imageBytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "red" } }).png().toBuffer();
  let response = await route.GET(request("imageId=image-1&preview=1"));
  assert.equal(response.status, 200);
  let metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.equal(metadata.width, 320); assert.equal(metadata.height, 240); assert.equal(metadata.format, "jpeg");
  response = await route.GET(request("imageId=image-1"));
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), imageBytes);
  imageBytes = await sharp(imageBytes).webp().toBuffer();
  response = await route.GET(request("imageId=image-1"));
  metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.equal(metadata.width, 800); assert.equal(metadata.format, "jpeg");
});

test("SVG and non-image payloads cannot be returned as active image content", async () => {
  imageBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"></svg>');
  const response = await route.GET(request("imageId=image-1"));
  assert.equal(response.status, 400);
});

test("storage URL validation rejects host confusion, credentials, traversal and unrelated objects", () => {
  const bases = ["https://storage.example.test/bucket/"];
  assert.equal(files.galleryStorageObject("https://storage.example.test/bucket/礼盒/image.png", bases), "礼盒/image.png");
  for (const source of ["https://storage.example.test.evil/bucket/image.png", "https://user:pass@storage.example.test/bucket/image.png", "https://storage.example.test/bucket2/image.png", "https://storage.example.test/bucket/%2e%2e/secret.png", "https://storage.example.test/bucket/a%2f..%2fsecret.png", "https://storage.example.test/bucket/image.png?token=secret"]) assert.throws(() => files.galleryStorageObject(source, bases));
});

test("local original reads stay inside uploads and reject missing or oversized files", async () => {
  const previous = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "goods-gallery-test-"));
  fs.mkdirSync(path.join(temp, "public/uploads"), { recursive: true });
  fs.writeFileSync(path.join(temp, "public/uploads/test.png"), "fixture");
  fs.writeFileSync(path.join(temp, "outside.png"), "secret");
  const big = path.join(temp, "public/uploads/big.png"); fs.writeFileSync(big, ""); fs.truncateSync(big, 21 * 1024 * 1024);
  try {
    process.chdir(temp);
    assert.equal((await files.readCustomerGalleryFile("test.png")).toString(), "fixture");
    await assert.rejects(files.readCustomerGalleryFile("/uploads/../../outside.png"));
    await assert.rejects(files.readCustomerGalleryFile("/uploads/..%2f..%2foutside.png"));
    await assert.rejects(files.readCustomerGalleryFile("missing.png"), /不存在/);
    await assert.rejects(files.readCustomerGalleryFile("big.png"), /20 MB/);
  } finally { process.chdir(previous); fs.rmSync(temp, { recursive: true, force: true }); }
});
