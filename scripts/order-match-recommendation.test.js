import { expect, test } from "bun:test";
import { getOrderMatchRecommendation } from "../src/lib/orderMatchRecommendation";

const source = {
  shopId: "nanshan",
  shopName: "南山店",
  itemName: "zippo打火机珐琅商标起源唐草花防风火机一套盒送男士朋友长辈爸爸生日礼物",
};

function product(id, name, extra = {}) {
  return { id, shopId: source.shopId, shopName: source.shopName, name, ...extra };
}

test("长订单标题可推荐词序不同的店内商品", () => {
  const candidate = product("lighter", "ZIPPO 珐琅唐草花防风打火机");
  expect(getOrderMatchRecommendation(source, [
    product("fuel", "ZIPPO打火机燃油133ml"),
    product("bag", "周六福小礼袋"),
    candidate,
  ])).toEqual({ product: candidate, reason: "品名关键词相近" });
});

test("商品类型或品牌相同不足以推荐", () => {
  expect(getOrderMatchRecommendation(source, [
    product("lighter", "ZIPPO打火机"),
    product("fuel", "ZIPPO打火机燃油133ml"),
  ])).toBeNull();
});

test("仅在店名对应唯一店铺时回退到店名匹配", () => {
  const candidate = product("lighter", "ZIPPO 珐琅唐草花防风打火机");
  const sourceWithoutShopId = { ...source, shopId: "" };
  expect(getOrderMatchRecommendation(sourceWithoutShopId, [candidate])?.product.id).toBe(candidate.id);
  expect(getOrderMatchRecommendation(sourceWithoutShopId, [
    candidate,
    product("other", "礼品袋", { shopId: "another-shop" }),
  ])).toBeNull();
});

test("多个品名相近的候选不提供一键采纳", () => {
  expect(getOrderMatchRecommendation(source, [
    product("one", "ZIPPO 珐琅唐草花防风打火机"),
    product("two", "ZIPPO 珐琅唐草花 防风打火机"),
  ])).toBeNull();
});
