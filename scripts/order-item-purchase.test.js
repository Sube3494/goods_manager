import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getAutoOutboundRecoveryMessage, OrderItemBundleGroup } from "../src/app/orders/OrderCard";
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

test("订单商品预填正常待入库采购单，不关联自动出库", () => {
  const draft = createOrderItemPurchaseDraft(target, [shop]);
  expect(draft.isDraft).toBe(true);
  expect(draft.status).toBe("Confirmed");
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
  expect(shortage.isDraft).toBeUndefined();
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

  expect(render()).toContain('aria-label="新建采购单：遥控车"');
  expect(render({ readOnly: true })).not.toContain("新建采购单");
  expect(render({ item: { ...item, matchedProduct: null } })).not.toContain("新建采购单");
});

test("手动改绑后，主商品行仍显示平台标题、图片和货号，匹配结果有独立入口", () => {
  const platformImage = "/platform-order-image.png";
  const image = "/matched-shop-product.png";
  const matchedProduct = {
    id: target.shopProductId,
    shopProductId: target.shopProductId,
    sourceType: "shopProduct",
    name: target.name,
    sku: "店铺货号",
    image,
    isManual: false,
    matchMethod: "id",
  };
  const item = {
    productName: "推送商品",
    productNo: "A100",
    quantity: 1,
    thumb: platformImage,
    platformImage,
    matchedProduct,
  };
  const render = (item) => renderToStaticMarkup(createElement(OrderItemBundleGroup, {
    item,
    index: 0,
    order: { platform: "美团", items: [item] },
    onOpenMatchEditor() {},
  }));

  expect(render(item)).toContain(`src="${platformImage}"`);
  const changed = render({ ...item, rawPayload: { manualMatchedProduct: matchedProduct } });
  expect(changed).toContain(`src="${platformImage}"`);
  expect(changed).toContain("推送商品");
  expect(changed).toContain("A100");
  expect(changed).toContain('aria-label="查看系统匹配商品"');
  expect(changed).toContain("dark:text-green-400");
  expect(changed).not.toContain(image);
  expect(changed).not.toContain("店铺货号");
  const unmatched = render({ ...item, matchedProduct: null });
  expect(unmatched).toContain('aria-label="未匹配，查看系统匹配商品"');
  expect(unmatched).toContain("dark:text-yellow-300");
  expect(unmatched.match(/>未匹配<\/span>/g)).toHaveLength(1);
});

test("组合换货主行只展示原下单商品，替代组合通过详情入口查看", () => {
  const item = {
    productName: "推送原商品",
    productNo: "A100",
    quantity: 1,
    platformImage: "/original-order.png",
    matchedProduct: { isCompositeMatch: true, orderOnlyReplacement: true, shopProductId: "first+second", sourceType: "shopProduct" },
    displayItems: [
      { name: "替代商品甲", sku: "B100", image: "/first.png", quantity: 2, displayType: "composite" },
      { name: "替代商品乙", sku: "B200", image: "/second.png", quantity: 1, displayType: "composite" },
    ],
  };
  const html = renderToStaticMarkup(createElement(OrderItemBundleGroup, {
    item, index: 0, order: { platform: "美团", items: [item], matchedShopId: "shop-1" }, onOpenMatchEditor() {},
  }));
  expect(html).toContain("推送原商品");
  expect(html).toContain('aria-label="查看系统匹配商品"');
  expect(html).toContain('aria-label="仅本单换货"');
  expect(html).not.toContain("替代商品甲");
  expect(html).not.toContain("替代商品乙");
});

test("已完成且已出库订单保留换货入口，只读和售后订单隐藏", () => {
  const item = { id: "item-1", productName: "原商品", quantity: 1, matchedProduct: {
    id: "product-1", shopProductId: "product-1", name: "原商品", sourceType: "shopProduct",
  } };
  const order = { id: "order-1", platform: "美团", status: "已完成", hasOutbound: true,
    matchedShopId: "shop-1", items: [item] };
  const render = (overrides = {}, props = {}) => renderToStaticMarkup(createElement(OrderItemBundleGroup, {
    item, index: 0, order: { ...order, ...overrides }, onOpenMatchEditor() {}, ...props,
  }));
  expect(render()).toContain('aria-label="仅本单换货"');
  expect(render({}, { readOnly: true })).not.toContain('aria-label="仅本单换货"');
  expect(render({ status: "已取消" })).not.toContain('aria-label="仅本单换货"');
  expect(render({ status: "已退款" })).not.toContain('aria-label="仅本单换货"');
  expect(render({ outboundReturnDetails: [{ reason: "客户退货", items: [] }] })).not.toContain('aria-label="仅本单换货"');
});

test("自动出库失败提示根据原因给出操作指引，不列出商品", () => {
  const shortage = "库存不足，请先创建采购单：长标题商品 缺 1 件";
  expect(getAutoOutboundRecoveryMessage(shortage, true))
    .toBe("库存不足。请点击商品名前的采购图标创建采购单，确认入库后再重试出库。");
  expect(getAutoOutboundRecoveryMessage(shortage))
    .toBe("库存不足。请通过系统采购流程完成入库后，再重试出库。");
  expect(getAutoOutboundRecoveryMessage("店铺商品匹配失败：天河店 / 商品 长标题商品 / 平台商品 ID 123"))
    .toBe("店铺商品匹配失败。请重新匹配正确的店铺商品后，再重试出库。");
});
