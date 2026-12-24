# 新年好运盲盒 · 头像揭晓版

公共网址 https://kangyooom-bit.github.io/new-year-blindbox/

三人熟人自选身份，任何能打开页面的人均可选择任意头像。请仅在三人之间分享。status 不返回作者，owner 在三人都拆盒后返回所选头像对应的作者昵称。刷新时按标签页内标记恢复。

增量更新只运行 owner_migration.sql，部署 blindbox 和 docs，不重置数据。使用 Node 24 和 @electric-sql/pglite 0.6.4 运行 node tests/run.mjs 验证隔离数据。
