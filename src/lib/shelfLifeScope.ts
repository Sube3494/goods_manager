import type { Prisma } from "../../prisma/generated-client";

// Store inventory belongs to the store owner. A shared catalog product or the
// user who originally entered a batch must never grant access to another store.
export function ownedShelfLifeBatchScope(userId: string): Prisma.ProductBatchWhereInput {
  return {
    OR: [
      { shopProduct: { shop: { userId } } },
      {
        shopProductId: null,
        OR: [
          { userId },
          { userId: null, purchaseOrderItem: { purchaseOrder: { userId } } },
          { userId: null, purchaseOrderItemId: null, product: { userId } },
        ],
      },
    ],
  };
}
