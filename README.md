# 新年好运盲盒

https://kangyooom-bit.github.io/new-year-blindbox/

点头像，确认身份。当前标签页用 sessionStorage 记住选择，切换身份会清空本地草稿。熟人自选模式，知道网址的人可以代选、投稿、查看或消耗对应的抽取机会。请只在三人之间分享。

## 服务端
POST blindbox，发送 participantId（suzhen、xiner、momo）、action（status、submit、draw），投稿时附 words 数组。数据库函数 blindbox_by_id 根据固定昵称对应原 UUID，沿用原事务、行锁和唯一约束。返回本人昵称、投稿标记、已完成人数、本人结果。旧摘要字段仅为兼容已有表保留，入口不再使用。全局关键词按 NFKC、去首尾空白及数据库 lower 去重。

## 维护
GitHub Pages 发布 main 的 /docs。Supabase 使用原项目，SITE_ORIGIN 为 https://kangyooom-bit.github.io。仅在服务端读取 SUPABASE_SERVICE_ROLE_KEY。更新函数用 supabase functions deploy blindbox --no-verify-jwt。已有项目保留原参与者，禁止重置表或重新初始化数据。
Node 24 安装 @electric-sql/pglite@0.6.4 后运行 node tests/run.mjs，使用隔离内存数据库。正式环境只用 status 验证。

## 三人循环
旧头像版使用 cycle_migration.sql 升级。第三人封存时在同一事务内随机选一个方向，按作者各随机选一词，以 keywords.drawn_by 保存接收者。draws 只记录揭晓，状态查询仅返回当前头像已揭晓的词。测试覆盖两个方向、六种投稿顺序、六种揭晓顺序，使用独立内存库和模拟时钟。头像自选无法防止冒选。

## V1.1
已有循环版只执行 progress_migration.sql，再部署 Edge Function。progress 仅包含昵称与封存标记。绘本纪念卡在浏览器本地生成，下载或长按保存 PNG。未封存的草稿不会跨刷新保存。
