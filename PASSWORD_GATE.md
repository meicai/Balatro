# 访问密码门（Cloudflare Worker · Static Assets）

本 fork 增加了边缘密码验证：**验证通过前，任何文件（包括游戏资源）都无法访问**。
实现位于 `src/worker.js`，由 Cloudflare Worker 在边缘节点执行，不是前端 JS 弹窗，无法通过查看源码或直接抓资源绕过。

> 部署形态：本站是 **Cloudflare Worker（Static Assets）**，域名 `balatro.meicai1990.workers.dev`，
> 部署命令 `npx wrangler deploy`。**不是 Pages**——所以用 Worker fetch 门，而不是 Pages Functions。
> 关键配置在仓库根 `wrangler.jsonc`：`assets.directory=./web`、`binding=ASSETS`、`run_worker_first=true`。
> `run_worker_first=true` 让每个请求（含静态资源）先过 `src/worker.js` 的密码门，验证通过才 `env.ASSETS.fetch` 放行。

## 部署步骤

1. Cloudflare Dashboard → Workers & Pages → 选中已连接的 `balatro` Worker（Connect to Git 本仓库）。
2. 构建设置（Builds → Settings，部署/预览命令为必填，保持默认即可）：
   - 构建命令（Build command）：**留空**（静态站无需构建；wrangler.jsonc 已声明全部配置）
   - 部署命令（Deploy command）：**`npx wrangler deploy`**（默认）
   - 预览命令（Preview command）：**`npx wrangler preview`**（默认）
   - 高级设置 → 路径（Root directory / Path）：**`/`**（仓库根，wrangler.jsonc 在此）
   - 使用 Cloudflare Access 保护：**关闭**（本站用自带密码门，无需再叠 Access）
3. 推送代码后触发一次部署（或点 Retry deployment）。`npx wrangler deploy` 读取 `wrangler.jsonc`，
   上传 `web/` 为静态资源并部署 `src/worker.js` 为边缘门。
4. 在 Worker 的 **Settings → Variables and Secrets** 添加**运行时**变量（不是 Build variables）：
   - 变量名：`SITE_PASSWORD`
   - 值：你的访问密码（自定义，不会出现在仓库和前端代码里）
   - 类型选 **Secret**（加密）；保存后即时生效，必要时 Retry deployment。
   - 未配置密码时整站返回 503（fail-closed），不会裸奔，可放心先部署再补密码。
5. 打开 `https://balatro.meicai1990.workers.dev/`，输入密码即可进入；30 天内免重复输入。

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

- 密码只存在于 Worker 运行时 Secret；cookie 是 HMAC-SHA256(密码, 固定串)，不知道密码无法伪造。
- 这能挡住所有普通访问者和直接抓资源的尝试；但拿到密码的人仍可下载资源——请勿外传密码。
- 原作版权归 LocalThunk / Playstack 所有，本站建议仅私人使用，不要公开分享网址。

## 存档提醒

游戏进度存在浏览器 localStorage（键前缀 `atb_balatro_fs:`），绑定域名。
换域名/换浏览器前，先用游戏工具栏 ⬇ 导出 JSON 存档，到新站 ⬆ 导入。