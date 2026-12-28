import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./permissions";

// Keep product, library and individual-media visibility independent of search filters.
export function customerGalleryProductWhere(user: SessionUser): Prisma.ProductWhereInput {
  return { deletedAt: null, ...(user.role === "SUPER_ADMIN" ? {} : { AND: [
    { OR: [{ userId: user.id }, { isPublic: true }] },
    { OR: [{ libraryId: null }, { library: { isPublic: true } }, { library: { authorizedUsers: { some: { id: user.id } } } }] },
  ] }) };
}

export function customerGalleryMediaWhere(user: SessionUser): Prisma.GalleryItemWhereInput {
  return { type: "image", ...(user.role === "SUPER_ADMIN" ? {} : { OR: [{ isPublic: true }, { userId: user.id }] }) };
}
