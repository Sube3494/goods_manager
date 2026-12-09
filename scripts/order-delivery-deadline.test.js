import { expect, test } from "bun:test";
import { formatCompactDateTime, getDeadlineDisplay, getDeliveryCompletion } from "../src/app/orders/OrderCard";
import { normalizeAutoPickOrderPayload } from "../src/lib/autoPickOrders";

const deliveryStart = Date.parse("2026-12-09T22:59:00+08:00") / 1000;
const deliveryEnd = Date.parse("2026-12-09T23:19:00+08:00") / 1000;
const deliveryTimeRange = "12-09 22:59-23:19";
const order = {
  id: "test-source-id",
  orderNo: "test-order",
  orderTime: "2026-12-09 22:24:00",
  userAddress: "测试地址",
  items: [{ productName: "测试商品", quantity: 1 }],
  platform: "淘宝",
  deliveryDeadline: "12-09 22:59",
};

test("淘宝订单同步优先采用送达结束时间，并支持纯文本时间段", () => {
  expect(normalizeAutoPickOrderPayload({
    ...order,
    delivery_time: deliveryStart,
    delivery_end: deliveryEnd,
  })?.deliveryDeadline).toBe("12-09 23:19");
  expect(normalizeAutoPickOrderPayload({
    ...order,
    delivery_time: deliveryStart,
    deliveryTimeRange,
  })?.deliveryDeadline).toBe("12-09 23:19");
});

test("已有淘宝订单从时间段或原始时间戳显示最晚送达", () => {
  expect(getDeadlineDisplay({ ...order, deliveryTimeRange })).toBe("12-09 23:19");
  expect(getDeadlineDisplay({ ...order, rawPayload: { delivery_end: deliveryEnd } })).toBe("12-09 23:19:00");
  expect(getDeadlineDisplay({ ...order, deliveryTimeRange: "12-09 23:50-12-10 00:10" })).toBe("12-10 00:10");
});

test("各平台使用各自的截止字段，等于截止时间算准时，晚一秒算超时", () => {
  for (const [platform, cutoff] of [
    ["淘宝", deliveryEnd + 58],
    ["京东", deliveryEnd + 58],
    ["美团", deliveryStart + 31],
    ["抖音", deliveryStart + 31],
    ["自定义平台", deliveryStart + 31],
  ]) {
    const sample = {
      ...order,
      platform,
      rawPayload: {
        delivery_time: deliveryStart + 31,
        delivery_end: deliveryEnd + 58,
        delivery: { finished_time: cutoff },
      },
    };
    const deadline = getDeadlineDisplay(sample);
    expect(deadline).toBe(cutoff === deliveryEnd + 58 ? "12-09 23:19:58" : "12-09 22:59:31");
    expect(formatCompactDateTime(deadline, true)).toBe(deadline);
    expect(getDeliveryCompletion(sample, deadline).label).toBe("准时送达");
    sample.rawPayload.delivery.finished_time += 1;
    expect(getDeliveryCompletion(sample, deadline).label).toBe("超时送达");
  }
});

test("美团预约使用窗口结束时间，跨午夜保留日期和秒数", () => {
  const base = Date.parse("2026-12-31T23:50:25+08:00") / 1000;
  const sample = {
    ...order,
    platform: "美团",
    isSubscribe: true,
    orderTime: "2026-12-31 22:01:00",
    rawPayload: { delivery_time: base, finished_time: base + 20 * 60 + 1 },
  };
  const deadline = getDeadlineDisplay(sample);
  expect(deadline).toBe("12-31 23:40:25-01-01 00:10:25");
  expect(getDeliveryCompletion(sample, deadline).label).toBe("超时送达");
});

test("历史分钟时间按分钟判断，自提和仅有系统完成时间的订单没有送达标签", () => {
  const sample = {
    ...order,
    deliveryTimeRange,
    rawPayload: { delivery: { finished_time: "0" }, finished_time: deliveryEnd + 59 },
  };
  const deadline = getDeadlineDisplay(sample);
  expect(getDeliveryCompletion(sample, deadline).label).toBe("准时送达");
  expect(getDeliveryCompletion({ ...sample, isPickup: true }, deadline).label).toBeNull();
  expect(getDeliveryCompletion({ ...order, completedAt: "2026-12-09 23:20:00" }, deadline).label).toBeNull();
});

test("淘宝自提和预约继续显示时间段，美团即时单继续显示起点", () => {
  expect(getDeadlineDisplay({ ...order, deliveryTimeRange, isPickup: true })).toBe(deliveryTimeRange);
  expect(getDeadlineDisplay({ ...order, deliveryTimeRange, isSubscribe: true })).toBe(deliveryTimeRange);
  expect(getDeadlineDisplay({ ...order, deliveryTimeRange, platform: "美团" })).toBe("12-09 22:59");
});
