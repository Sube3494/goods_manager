# AstrBot 订单通知接入

插件独立仓库：`https://github.com/Sube3494/astrbot_plugin_goods_orders`。

## Goods 部署

1. 部署本次 Goods 代码和 Prisma schema。
2. 使用 Goods 的数据库连接执行 `prisma/manual-migrations/20270102_add_order_bot.sql`。迁移可重复执行；不会给历史订单生成提醒。它创建三个通知表、状态分类函数和订单事务触发器，不修改业务订单数据。
3. 运行 `node node_modules/prisma/build/index.js generate` 并重启 Goods。
4. 在「订单 → 订单提醒 → 机器人」生成连接密钥，并将密钥填入 AstrBot 插件。服务端仅保存密钥摘要。
5. 在机器人目标会话执行 `/goods bind`，再执行 `/goods test`；Goods 页面可查看最近连接、待发送和重试数量，并解除绑定。

`prisma db push` 无法创建触发器，必须执行上述 SQL。停用通知会暂停拉取且不记录停用期间的新订单事件；已排队消息保留。解除会话绑定会清除该会话积压。首次绑定只接收之后的事件。

## 接口

- `/api/orders/bot`：使用 Goods 登录会话和 `order:manage` 权限，读取连接信息、生成/重置密钥、启停、解绑和排队测试消息。
- `POST /api/integrations/order-bot`：使用独立的 `Authorization: Bearer goods_bot_…` 密钥，支持 `bind`、`unbind`、`status`、`test`、`claim`、`ack`、`nack`。该接口绕过浏览器 Cookie 门禁，在处理器中验证密钥、账号状态和当前订单权限。

每个会话单独持久化投递。SQL 领取使用 `SKIP LOCKED` 和 120 秒租约，发送失败按指数退避重试；确认必须匹配当前租约和所属连接。所有队列时间统一为 UTC，租约、重试与确认均使用数据库时钟。

事务触发器在提交时执行，能读取同事务内写入的订单商品；相同状态重复同步不会重复通知。只投递订阅的语义状态变化，不把首次导入的终态订单当成新单。事件载荷使用字段白名单，不携带顾客联系信息。

插件本地成功回执用于处理服务端确认丢失和重启恢复。由于聊天平台不提供统一幂等发送接口，语义为至少一次投递；极少数崩溃窗口仍可能重复，不承诺消息已读或已接单。

## 验证

`node scripts/order-bot.test.cjs` 使用独立随机 schema 验证真实触发器、实际接口、事务回滚、隐私、筛选、并发租约、重试、账号隔离与密钥轮换，完成后清理测试 schema。

Python 客户端和投递测试在独立插件仓库执行：`python -m unittest discover -s . -p 'test_*.py' -v`。
