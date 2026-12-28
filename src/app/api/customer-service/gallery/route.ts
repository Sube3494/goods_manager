import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import prisma from "@/lib/catalogPrisma";
import { hasPermission } from "@/lib/permissions";
import { imApiContext, imApiError, imJson, imPageNumber } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";
import { customerGalleryMediaWhere, customerGalleryProductWhere } from "@/lib/customerServiceGallery";
import { readCustomerGalleryFile } from "@/lib/customerServiceGalleryFile";
import { findMatchingShopRecord } from "@/lib/shopIdentity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user } = await imApiContext(request, "customer-service:send");
    if (!hasPermission(user, "gallery:download")) throw new ImError("使用实物相册发图需要相册下载权限，本地上传仍可使用", 403);
    const query = request.nextUrl.searchParams;
    const productScope = customerGalleryProductWhere(user);
    const mediaScope = customerGalleryMediaWhere(user);
    const imageId = query.get("imageId");
    if (imageId) {
      if (imageId.length > 150) throw new ImError("图片标识不正确", 400);
      const image = await prisma.galleryItem.findFirst({ where: { AND: [mediaScope, { id: imageId, product: productScope }] }, select: { url: true } });
      if (!image) throw new ImError("图片不存在或没有访问权限", 404);
      const bytes = await readCustomerGalleryFile(image.url);
      const processor = sharp(bytes, { limitInputPixels: 40000000, animated: false });
      const metadata = await processor.metadata();
      if (!["jpeg", "png", "webp", "gif", "heif", "avif", "bmp"].includes(metadata.format || "")) throw new ImError("该相册文件不是支持的图片", 400);
      const preview = query.get("preview") === "1";
      const unchanged = !preview && ["jpeg", "png", "gif"].includes(metadata.format!) && bytes.length <= 5 * 1024 * 1024;
      const output = unchanged ? bytes : await processor.rotate().resize({ width: preview ? 320 : 4096, height: preview ? 320 : 4096, fit: "inside", withoutEnlargement: true }).jpeg({ quality: preview ? 75 : 88 }).toBuffer();
      if (output.length > 5 * 1024 * 1024) throw new ImError("图片处理后仍超过 5 MB，请压缩图片或截图后上传", 413);
      const mime = unchanged ? `image/${metadata.format}` : "image/jpeg";
      return new NextResponse(new Uint8Array(output), { headers: { "Content-Type": mime, "Content-Length": String(output.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    }
    const page = imPageNumber(query.get("page"));
    const keyword = (query.get("query") || "").trim().slice(0, 100);
    const shopName = (query.get("shopName") || "").trim().slice(0, 120);
    const category = query.get("category") || "";
    const autoBind = query.get("autoBind") === "1";
    let libraryId = query.get("libraryId") || "";
    let defaultLibraryId = "";
    let matchedShopName = "";

    const libraries = await prisma.productLibrary.findMany({
      where: { products: { some: { AND: [productScope, { gallery: { some: mediaScope } }] } } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });

    if (shopName && (autoBind || !libraryId)) {
      const shops = await prisma.shop.findMany({
        where: { libraryId: { not: null }, ...(user.role === "SUPER_ADMIN" ? {} : { userId: user.id }) },
        select: { id: true, name: true, address: true, externalId: true, addressBookId: true, libraryId: true },
      });
      const matched = findMatchingShopRecord(shops, { name: shopName });
      if (matched?.libraryId && libraries.some(item => item.id === matched.libraryId)) {
        defaultLibraryId = matched.libraryId;
        matchedShopName = matched.name || shopName;
        if (autoBind && !libraryId) {
          libraryId = matched.libraryId;
        }
      }
    }

    const where = { AND: [productScope, { gallery: { some: mediaScope } },
      ...(keyword ? [{ OR: [{ name: { contains: keyword } }, { sku: { contains: keyword } }, { pinyin: { contains: keyword } }] }] : []),
      ...(libraryId ? [{ libraryId }] : []), ...(category ? [{ category: { name: category } }] : []),
    ] };
    const [products, total, categories] = await Promise.all([
      prisma.product.findMany({ where, skip: (page - 1) * 12, take: 12, orderBy: [{ sku: "asc" }, { id: "asc" }], select: { id: true, name: true, sku: true,
        gallery: { where: mediaScope, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } } } }),
      prisma.product.count({ where }),
      prisma.category.findMany({ where: { products: { some: { AND: [productScope, { gallery: { some: mediaScope } }] } } }, select: { name: true }, orderBy: { name: "asc" } }),
    ]);
    return imJson({ products, total, page, hasMore: page * 12 < total, libraries, categories, ...(defaultLibraryId ? { defaultLibraryId, matchedShopName } : {}) });
  } catch (error) { return imApiError(error); }
}
