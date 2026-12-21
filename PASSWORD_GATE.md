# 访问密码门（Cloudflare Pages Functions）

本 fork 增加了边缘密码验证：**验证通过前，任何文件（包括游戏资源）都无法访问**。
实现位于仓库根的 `functions/_middleware.js`，由 Cloudflare Pages 在边缘节点执行，不是前端 JS 弹窗，无法通过查看源码或直接抓资源绕过。

> 位置说明：**Root directory（高级设置 → 路径）设为 `/`（仓库根）**。
> Pages Functions 要求 `/functions` 位于项目根（即路径所指目录），且不能放进静态输出目录里。
> 部署命令 `npx wrangler pages deploy web` 只把 `web/` 作为静态内容上传，`functions/` 在仓库根被自动编译为边缘中间件。

## 部署步骤

1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git，选择本仓库。
2. 构建设置（新版 UI 字段，部署/预览命令为必填）：
   - Framework preset：**None**
   - 构建命令（Build command）：**`exit 0`**（静态站无需构建；官方建议用 `exit 0` 以启用 Pages Functions）
   - 部署命令（Deploy command）：**`npx wrangler pages deploy web`**
   - 预览命令（Preview command）：**`npx wrangler pages deploy web`**
   - 高级设置 → 路径（Root directory / Path）：**`/`**
   - 使用 Cloudflare Access 保护：**关闭**（本站用自带密码门，无需再叠 Access）
3. 部署后在 Settings → Variables and Secrets（环境变量）为 **Production** 添加：
   - 变量名：`SITE_PASSWORD`
   - 值：你的访问密码（自定义，不会出现在仓库和前端代码里）
   - 添加后点 **Retry deployment / 重新部署** 使其生效（环境变量改动在下次部署生效）。
   - 未配置密码时整站返回 503（fail-closed），不会裸奔，可放心先部署再补密码。
4. 打开 `https://<项目名>.pages.dev`，输入密码即可进入；30 天内免重复输入。

## 行为说明

| 场景 | 结果 |
| --- | --- |
| 未带有效凭证访问任何路径（含 /assets/*） | 401 密码页 |
| 提交正确密码 | 303 跳回原路径，下发 HttpOnly + Secure + SameSite=Lax cookie（30 天） |
| 提交错误密码 | 401 并提示重试 |
| 伪造/过期 cookie | 401 |
| 未配置 SITE_PASSWORD | 整站 503（fail-closed，绝不裸奔） |
| 修改 SITE_PASSWORD | 所有旧 cookie 立即失效，需重新输入 |

## 安全边界（诚实声明）

- 密码只存在于 Pages 环境变量；cookie 是 HMAC-SHA256(密码, 固定串)，不知道密码无法伪造。
- 这能挡住所有普通访问者和直接抓资源的尝试；但拿到密码的人仍可下载资源——请勿外传密码。
- 原作版权归 LocalThunk / Playstack 所有，本站建议仅私人使用，不要公开分享网址。

## 存档提醒

游戏进度存在浏览器 localStorage（键前缀 `atb_balatro_fs:`），绑定域名。
换域名/换浏览器前，先用游戏工具栏 ⬇ 导出 JSON 存档，到新站 ⬆ 导入。