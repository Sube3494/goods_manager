import { expect, test } from "bun:test";
import { isAutoPickPickupOrder } from "../src/lib/autoPickOrderStatus";

test("即时配送的收货地址可以包含自提字样", () => {
  const order = {
    userAddress: "商场内的门店（店里面自提）",
    rawPayload: { user_remark: "在自提点交接", delivery: { track: "待取货" } },
  };
  expect(isAutoPickPickupOrder(order)).toBe(false);
  expect(isAutoPickPickupOrder({
    ...order,
    status: "待骑手到店",
    delivery: { logisticName: "商家自配" },
  })).toBe(false);
});

test("明确的配送信号覆盖旧订单中的自提占位地址", () => {
  const order = { userAddress: "到店自提" };
  expect(isAutoPickPickupOrder({ ...order, delivery: { logisticName: "自配" } })).toBe(false);
  expect(isAutoPickPickupOrder({ ...order, status: "待骑手到店" })).toBe(false);
  expect(isAutoPickPickupOrder({
    ...order,
    rawPayload: { delivery_time_format: "18:12前送达" },
  })).toBe(false);
});

test("保留明确自提方式以及旧自提订单的识别", () => {
  expect(isAutoPickPickupOrder({
    status: "待取货",
    rawPayload: { fulfilment_type_name: "顾客到店自取" },
  })).toBe(true);
  expect(isAutoPickPickupOrder({ userAddress: "到店自提" })).toBe(true);
  expect(isAutoPickPickupOrder({ rawPayload: { channel_tag: "other" } })).toBe(true);
  expect(isAutoPickPickupOrder({
    rawPayload: { channel_tag: "other", delivery_id: "123" },
  })).toBe(false);
});
