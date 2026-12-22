# 新年好运盲盒

V0.2 接入版，https://kangyooom-bit.github.io/new-year-blindbox/。仅 docs 目录用于静态发布。原图、头像和暖色布局来自原型。

## 本地验证
Node 24，仓库根目录执行 npm install --no-save --ignore-scripts @electric-sql/pglite@0.6.4 和 node tests/run.mjs。测试使用临时角色、随机测试码、实际 Edge 处理函数和 PostgreSQL WASM。模拟 Deno 环境及 PostgREST 转发，单连接不能验证真实锁竞争。

## 部署顺序
1. 登录已有 new-year-blindbox，核对项目引用、表及函数定义、现有数据和授权。脚本针对空库或未改动的初稿。若存在同名对象或历史数据先核对及备份，不能覆盖活动。SQL Editor 运行 supabase_schema.sql，再执行本机仓库外 ../../work/seed.sql 一次。核对 participants 三行、keywords 和 draws 均为空。禁止发布 seed 文件。
2. 本次三份参与码由 Node crypto.randomBytes 各生成 16 字节，十六进制编码，数据库只保存 SHA-256 摘要。本机 ../../work/codes.dpapi 已用当前 Windows 用户加密。仅在本机私密窗口使用 PowerShell 读取，逐人私发，不要共享屏幕或记录终端输出。
   
       $s = Get-Content ../../work/codes.dpapi | ConvertTo-SecureString
       [Net.NetworkCredential]::new('', $s).Password | ConvertFrom-Json

3. 用 GitHub CLI 登录并创建免费 Pages 可用的公开仓库，只推送本项目源码。核对公开素材范围。把 docs/app.js 的 PROJECT_REF 替换为项目引用。设置 Supabase Function secret SITE_ORIGIN 为 Pages 的 HTTPS 源（不含路径和末尾斜杠）。核对托管环境 SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY。使用 supabase functions deploy blindbox --project-ref 项目引用。JWT 验证关闭，依赖独立随机码，CORS 只限制浏览器。每实例每分钟 120 请求是粗略限流。
4. 使用 GitHub Pages 的 main 分支 /docs 目录发布。不要发布仓库根目录。核验 HTTPS、手机竖屏、桌面输入、预检、错误响应。用隔离测试库并行发起多个独立 HTTP 请求，核对 draws 仅三行、三词不同、无人自抽、重登可恢复。正式环境只做非破坏性状态检查，不能替朋友消耗投稿或抽取机会。三台设备分别登录，活动时确认前台约 10 秒同步。

## 规则与隐私
status / submit / draw 均 POST JSON，传 action 和 code，投稿另传 words。成功只返回 me、submitted、completed、keyword。completed 为 3 即可开奖。参与码不进 URL 或浏览器存储。丢失响应可重新登录。以 NFKC 和去首尾空白后的 Unicode 码点计数，全局按数据库 lower 去重。不同人撞词时整组回滚，不指出具体词。全局拒重仍可能让人通过试投猜测词是否存在。三人互相分享结果也可能推断作者。不要在词里留下署名。

