import { expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InventoryService } from "../src/services/inventoryService";
mock.module("../src/components/ui/Toast", () => ({ useToast: () => ({ showToast: () => {} }) }));
const { OrderCard, OrderItemBundleGroup, OrderStatusProfitPreview, getOrderProfitPreviewItems } = await import("../src/app/orders/OrderCard");

test("自动匹配和本单换货的主商品行都保留平台原图和标题", () => {
  const shopImage = "https://example.com/matched.jpg";
  const orderImage = "https://example.com/ordered.jpg";
  const item = {
    id: "item-1", productName: "下单商品", productNo: "AAA", quantity: 1,
    thumb: orderImage, platformImage: orderImage,
    displayItems: [{ name: "店铺匹配商品", sku: "BBB", image: shopImage, quantity: 1 }],
    matchedProduct: { name: "店铺匹配商品", shopProductId: "shop-item", matchMethod: "id" },
  };
  const render = (value) => renderToStaticMarkup(React.createElement(OrderItemBundleGroup, {
    item: value, index: 0, order: { platform: "美团", status: "待配送" }, onOpenMatchEditor: () => {},
  }));

  const matched = render(item);
  expect(matched).toContain('alt="平台订单图 · 下单商品"');
  expect(matched).toContain(`src="${orderImage}"`);
  expect(matched).toContain('title="下单商品"');
  expect(matched).toContain('aria-label="查看系统匹配商品"');
  expect(matched).not.toContain("店铺匹配商品");
  expect(matched).not.toContain(shopImage);

  const replaced = render({ ...item, matchedProduct: { ...item.matchedProduct, orderOnlyReplacement: true } });
  expect(replaced).toContain(`src="${orderImage}"`);
  expect(replaced).toContain("本单换货");

  const withoutPlatformImage = render({ ...item, thumb: shopImage, platformImage: null });
  expect(withoutPlatformImage).not.toContain(shopImage);
  expect(withoutPlatformImage).not.toContain("平台订单图");
});

test("待配送订单的预计货品成本和明细包含采购运费", () => {
  const cameraBatch = { quantity: 5, costPrice: 85, purchaseOrder: {
    shippingFees: 10, items: [{ id: "camera", quantity: 5, costPrice: 85 }],
  } };
  const order = { status: "待配送", platform: "美团", items: [
    { quantity: 1, displayItems: [
      { name: "相机", quantity: 1, costPrice: 85, estimatedPurchaseCost: {
        unitCost: InventoryService.resolveBatchUnitCost(cameraBatch), feeLabel: "采购运费",
      } },
      { name: "礼袋", quantity: 1, costPrice: 1.13 },
    ] },
  ] };
  const items = getOrderProfitPreviewItems(order);
  const estimatedCost = Math.round(items.reduce((sum, item) => sum + item.costPrice * item.quantity, 0) * 100);
  expect(estimatedCost).toBe(8813);
  expect(items[0].costComposition).toEqual({ baseUnitCost: 8500, additionalFee: 200, feeLabel: "采购运费" });
  expect(items[1].costComposition).toBeUndefined();
});

test("买两件退一件仍可悬停预估利润，成本仅计剩余一件", () => {
  const order = { status: "配送中", platform: "美团", actualPaid: 73010, expectedIncome: 34319,
    refundAmount: 36500, hasOutbound: false, items: [{ quantity: 2,
      rawPayload: { number: 2, part_refund_title: "已退款1件" },
      displayItems: [{ name: "玩偶", quantity: 2, costPrice: 60 }] }] };
  const items = getOrderProfitPreviewItems(order);
  expect(items[0].quantity).toBe(1);
  expect(items.reduce((sum, item) => sum + item.quantity * item.costPrice, 0)).toBe(60);
  const render = (value, canViewProductCosts = true) => renderToStaticMarkup(React.createElement(OrderStatusProfitPreview,
    { order: value, canViewProductCosts }, React.createElement("span", null, "配送中")));
  expect(render(order)).toContain("查看当前订单利润");
  expect(render({ ...order, refundAmount: 73010 })).not.toContain("查看当前订单利润");
  expect(render(order, false)).not.toContain("查看当前订单利润");
  expect(render({ ...order, items: [{ ...order.items[0], displayItems: [{ name: "玩偶", quantity: 2 }] }] })).not.toContain("查看当前订单利润");
  const bundle = getOrderProfitPreviewItems({ ...order, items: [{ ...order.items[0], displayItems: [
    { name: "主商品", quantity: 2, costPrice: 60 }, { name: "配件", quantity: 4, costPrice: 5 },
  ] }] });
  expect(bundle.map((item) => item.quantity)).toEqual([1, 2]);
});

test("确认的零成本商品参与订单利润预估，缺失成本仍阻止预估", () => {
  const order = {
    status: "待配送", platform: "美团", actualPaid: 10000, expectedIncome: 9400, hasOutbound: false,
    items: [
      { quantity: 1, displayItems: [{ name: "玩偶", quantity: 1, costPrice: 26.51 }] },
      { quantity: 1, matchedProduct: { name: "专人配送", costPrice: 0 } },
    ],
  };
  const render = () => renderToStaticMarkup(React.createElement(OrderStatusProfitPreview, { order }, React.createElement("span", null, "待配送")));
  expect(getOrderProfitPreviewItems(order).map(item => item.costPrice)).toEqual([26.51, 0]);
  expect(render()).toContain("查看当前订单利润");
  order.items[1].matchedProduct.costPrice = null;
  expect(render()).not.toContain("查看当前订单利润");
});

test("退款订单卡片保留原实付，展示退款后到手及商品退款原因", () => {
  const item = { productName: "保温杯", productNo: "B31", quantity: 5, rawPayload: { id: "10469227", number: 5, part_refund_title: "已退款2件" } };
  const order = { id: "order-1", platform: "美团", orderNo: "test-order", dailyPlatformSequence: 2,
    status: "已完成", orderTime: "2026-10-11T05:21:00Z", userAddress: "测试地址", distanceIsLinear: false,
    actualPaid: 66110, expectedIncome: 37290, platformCommission: 2380, refundAmount: 26440, items: [item],
    rawPayload: { cancelDetails: [{ id: "2", source_cancel_id: "refund-1", status: "1", title: "确认退款", reason: "改数量", total_price: 264.4,
      goods_format: JSON.stringify([{ order_goods_id: "10469227", number: 2 }]) }] } };
  const noop = () => {};
  const html = renderToStaticMarkup(React.createElement(OrderCard, { order, expanded: false, actingId: "",
    onToggleExpanded: noop, onRunAction: noop, onOpenCostBackfill: noop, onOpenMatchEditor: noop }));
  expect(html).toMatch(/实付<\/span><span[^>]*>¥661\.10/);
  expect(html).toContain("¥372.90");
  expect(html).toContain("¥23.80");
  expect(html).toContain("¥264.40");
  expect(html).toContain("改数量 · 退款 ¥264.40");
  expect(html).toContain("2/5 件");
});

test("线下订单卡片直接提供到手编辑，保留只读、作废和京东限制", () => {
  const order = { id: "order-1", orderNo: "OFFLINE-1", platform: "线下交易", status: "已完成",
    orderTime: "2026-10-11T05:21:00Z", actualPaid: 10000, expectedIncome: 10000, items: [] };
  const noop = () => {};
  const render = (value, readOnly = false) => renderToStaticMarkup(React.createElement(OrderCard, {
    order: value, readOnly, expanded: false, actingId: "", onToggleExpanded: noop,
    onRunAction: noop, onOpenCostBackfill: noop, onOpenMatchEditor: noop,
  }));
  expect(render(order)).toContain('aria-label="修改商家到手"');
  expect(render({ ...order, platform: "other" })).toContain('aria-label="修改商家到手"');
  expect(render(order, true)).not.toContain('aria-label="修改商家到手"');
  expect(render({ ...order, status: "已删除" })).not.toContain('aria-label="修改商家到手"');
  expect(render({ ...order, platform: "京东" })).not.toContain('aria-label="修改商家到手"');
});
