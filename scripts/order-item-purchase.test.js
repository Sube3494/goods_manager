import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrderItemBundleGroup } from "../src/app/orders/OrderCard";
import { createOrderItemPurchaseDraft, createOrderShortagePurchaseDraft } from "../src/lib/orderShortagePurchase";

const shop = { id: "shop-1", name: "天河店", address: "天河店地址" };
const target = {
  name: "遥控车",
  sku: "T015",
  image: null,
  quantity: 2,
  shopProductId: "shop-product-1",
  shopName: shop.name,
};

test("订单商品直接入库预填实际门店商品，不关联自动出库", () => {
  const draft = createOrderItemPurchaseDraft(target, [shop]);
  expect(draft.directReceive).toBe(true);
  expect(draft.sourceOrderId).toBeUndefined();
  expect(draft.type).toBe("Purchase");
  expect(draft.shopName).toBe(shop.name);
  expect(draft.shippingAddress).toBe(shop.address);
  expect(draft.items[0]).toMatchObject({
    shopProductId: target.shopProductId,
    quantity: 2,
    product: { sku: "T015" },
  });

  const shortage = createOrderShortagePurchaseDraft([
    { ...target, missingQuantity: 4, uncoveredMissingQuantity: 1 },
  ], "order-1", [shop]);
  expect(shortage.sourceOrderId).toBe("order-1");
  expect(shortage.items[0].quantity).toBe(1);
  expect(shortage.directReceive).toBeUndefined();
});

test("商品标题显示采购入口，未匹配和只读商品没有入口", () => {
  const item = {
    id: "item-1",
    productName: target.name,
    productNo: target.sku,
    quantity: target.quantity,
    matchedProduct: {
      id: target.shopProductId,
      shopProductId: target.shopProductId,
      sourceType: "shopProduct",
      name: target.name,
    },
  };
  const order = { id: "order-1", platform: "抖店", items: [item], matchedShopName: shop.name };
  const props = { item, index: 0, order, deleted: false, onOpenMatchEditor() {}, onOpenItemPurchase() {} };
  const render = (overrides) => renderToStaticMarkup(createElement(OrderItemBundleGroup, { ...props, ...overrides }));

  expect(render()).toContain('aria-label="采购入库：遥控车"');
  expect(render({ readOnly: true })).not.toContain("采购入库");
  expect(render({ item: { ...item, matchedProduct: null } })).not.toContain("采购入库");
});
