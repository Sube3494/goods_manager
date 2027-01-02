BEGIN;

CREATE TABLE IF NOT EXISTS "OrderBotConnection" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE REFERENCES "User"("id") ON DELETE CASCADE,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS "OrderBotTarget" (
  "id" TEXT PRIMARY KEY,
  "connectionId" TEXT NOT NULL REFERENCES "OrderBotConnection"("id") ON DELETE CASCADE,
  "sessionId" TEXT NOT NULL,
  "shops" TEXT[] NOT NULL DEFAULT '{}',
  "platforms" TEXT[] NOT NULL DEFAULT '{}',
  "events" TEXT[] NOT NULL DEFAULT ARRAY['new_order', 'order_cancelled'],
  "onlyReal" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', CURRENT_TIMESTAMP),
  UNIQUE ("connectionId", "sessionId")
);
CREATE TABLE IF NOT EXISTS "OrderBotDelivery" (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "targetId" TEXT NOT NULL REFERENCES "OrderBotTarget"("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', CURRENT_TIMESTAMP),
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', CURRENT_TIMESTAMP),
  "leaseUntil" TIMESTAMP(3),
  "leaseToken" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT
);
CREATE INDEX IF NOT EXISTS "OrderBotDelivery_targetId_sentAt_availableAt_idx"
  ON "OrderBotDelivery"("targetId", "sentAt", "availableAt");

CREATE OR REPLACE FUNCTION goods_order_bot_status(value TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN value ~* '删除|^(delete|deleted)$' THEN 'order_deleted'
    WHEN value ~* '已完成|订单完成|配送完成|已送达|^(done|completed|complete|finished|finish)$' THEN 'order_completed'
    WHEN value ~* '取消|已关闭|^(已退款|全额退款|退款成功|cancel|cancelled|canceled|closed)$' THEN 'order_cancelled'
    WHEN value ~* '配送中|派送中|^delivering$' THEN 'order_delivering'
    ELSE 'pending'
  END;
$$;

CREATE OR REPLACE FUNCTION goods_order_bot_enqueue() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  row_data JSONB;
  event_kind TEXT;
  shop_name TEXT;
  brush BOOLEAN;
  snapshot JSONB;
  product_summary TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := to_jsonb(OLD);
    event_kind := 'order_deleted';
  ELSE
    row_data := to_jsonb(NEW);
    event_kind := goods_order_bot_status(NEW."status");
    IF TG_OP = 'INSERT' THEN
      -- Historical imports in terminal states must not look like fresh orders.
      IF event_kind = 'pending' OR event_kind = 'order_delivering' THEN
        event_kind := 'new_order';
      ELSE
        RETURN NULL;
      END IF;
    ELSIF event_kind = 'pending'
       OR event_kind = goods_order_bot_status(OLD."status") THEN
      RETURN NULL;
    END IF;
  END IF;

  shop_name := COALESCE(NULLIF(row_data #>> '{rawPayload,systemMeta,resolvedShop,name}', ''),
    NULLIF(row_data #>> '{rawPayload,rawShopName}', ''),
    NULLIF(row_data #>> '{rawPayload,extend,channel_name}', ''),
    NULLIF(row_data #>> '{rawPayload,channel_name}', ''),
    NULLIF(row_data #>> '{rawPayload,shop_name}', ''),
    NULLIF(row_data #>> '{rawPayload,shopName}', ''),
    NULLIF(row_data #>> '{rawPayload,storeName}', ''),
    NULLIF(row_data #>> '{rawPayload,merchantName}', ''),
    NULLIF(row_data #>> '{rawPayload,merchant_name}', ''), '');
  brush := COALESCE(row_data #>> '{rawPayload,systemMeta,mainSystemSelfDelivery,triggered}', '') = 'true';
  IF NOT EXISTS (
    SELECT 1 FROM "OrderBotConnection" c JOIN "OrderBotTarget" t ON t."connectionId" = c."id"
    WHERE c."userId" = row_data->>'userId' AND c."enabled"
  ) THEN RETURN NULL; END IF;
  -- Deferred execution sees nested item writes in the same transaction.
  SELECT string_agg(left(i."productName", 80) || ' ×' || i."quantity"::text, '、')
    INTO product_summary
    FROM (SELECT "productName", "quantity" FROM "AutoPickOrderItem"
      WHERE "orderId" = row_data->>'id' ORDER BY "createdAt", "id" LIMIT 3) i;
  -- Only an allowlist of business fields leaves the order table.
  snapshot := jsonb_build_object(
    'orderId', row_data->>'id', 'orderNo', row_data->>'orderNo',
    'platform', row_data->>'platform', 'shopName', shop_name,
    'status', row_data->>'status', 'actualPaid', row_data->'actualPaid',
    'dailySequence', row_data->'dailyPlatformSequence',
    'orderTime', row_data->'orderTime', 'productSummary', product_summary);

  INSERT INTO "OrderBotDelivery" ("targetId", "kind", "payload")
  SELECT t."id", event_kind, snapshot
  FROM "OrderBotTarget" t
  JOIN "OrderBotConnection" c ON c."id" = t."connectionId"
  WHERE c."userId" = row_data->>'userId' AND c."enabled"
    AND event_kind = ANY(t."events")
    AND (NOT t."onlyReal" OR NOT brush)
    AND (cardinality(t."shops") = 0 OR shop_name = ANY(t."shops"))
    AND (cardinality(t."platforms") = 0 OR row_data->>'platform' = ANY(t."platforms"));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS goods_order_bot_notify ON "AutoPickOrder";
CREATE CONSTRAINT TRIGGER goods_order_bot_notify
AFTER INSERT OR UPDATE OR DELETE ON "AutoPickOrder"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION goods_order_bot_enqueue();

COMMIT;
