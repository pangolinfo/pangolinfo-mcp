# 社媒Collector工具

`collect_social_data` → `POST /api/v1/social/{api}`，支持`SOCIAL_COLLECTOR_KEYS`中的46种操作。

入参：api、target、各接口开放的options；去除target首尾空白后须为1–2048字符。输入Schema按操作过滤，隐藏字段与未知字段忽略。搜索、评论maxPages默认1、最大5；正整数超限截断，数字字符串、0、负数、小数拒绝。topics接受数组或英文逗号分隔字符串，去空白/空项后最多10项。普通/独立回复模式的固定参数只在Java注入，MCP不持有上游密钥。

超时不再是工具输入，内部使用75秒截止，HTTP客户端等待90秒。日志只记录操作名。客户只能使用Pangolinfo Key。

计费由Java后端完成：主体0.8/条，post/home附带一页数据免费；FB评论含嵌套回复，其他平台普通评论仅一级。YouTube/Facebook/Reddit/TikTok独立回复按直接回复收费，FB含嵌套。字幕按非空轨道计费。输出保留pointCost和billing，规则版本social-primary-v2。

操作枚举及social_collector_schema.ts从crawler-ext-service内的`social-collector/public-contract.json`生成：`python scripts/generate-social-collector-docs.py`，与双语文档/Playground同源。内部OpenAPI不再直接作为公开参数契约。

验证：`npm run typecheck`、`npm run build`、`npx tsx --test tests/social-collector.test.ts`。
