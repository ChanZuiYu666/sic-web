# SIC Web — 基础设施（infra）

Cloudflare Worker：给前端提供鉴权后的上传/下载接口。
文件本体存 **GitHub 私有仓库的 Release 附件**，令牌只在 Worker 用，绝不进前端。

## 目录

- `wrangler.toml` — Worker 配置 + 仓库/Release 变量
- `worker/src/index.js` — 四个接口的实现
- `.env.example` — 本地开发环境变量模板

## 接口

| 方法 | 路径 | 作用 | 鉴权 |
|---|---|---|---|
| GET | `/api/download?key=gh:<asset_id>` | 换取 GitHub 短时效直链并跳转下载 | 公开资源匿名；内部资源需成员 JWT |
| POST | `/api/upload?filename=xxx` | 上传文件到 Release 附件（body 为文件二进制），返回 `{key, name, size}` | 成员 JWT |
| GET | `/api/repos?repo=&path=` | 代理 GitHub Contents API | 无，可配白名单 |
| GET | `/api/resources?visibility=` | 资源元数据列表 | 匿名只读 public |

上传返回 `key`（形如 `gh:12345678`），前端把它当作该文件的 `r2_key` 写进 `resources` 表；下载时用这个 key 调 `/api/download`。

## 需要填的密钥（敏感，绝不进仓库）

```bash
只需 3 个 secret（Worker 把用户 JWT 交给 Supabase 验，不再需要 JWT secret）：
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GITHUB_TOKEN`

```
# 命令行版（本地 wrangler 可用时）：
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GITHUB_TOKEN
```

### 这些值去哪拿

- `SUPABASE_URL`：Supabase 项目 Settings → General → Project URL，即 `https://xkhbiyblzqkfcnydlpgr.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY`：Settings → API Keys → Secret keys → default（`sb_secret_...` 开头，**绝不能进前端**）
- `GITHUB_TOKEN`：GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens，只授权 `sic-web-files` 仓库、Contents 读写（用户已生成并安全保存）

> 网页版部署时在 Cloudflare Worker → Settings → Variables 里逐条加这 3 个 Secret（Type 选 Secret），效果等同 `wrangler secret put`。

仓库地址、Release 标签等非敏感值在 `wrangler.toml` 的 `[vars]` 里，已填好默认值。

## 本地跑

```bash
npm install
npx wrangler dev        # 默认 http://localhost:8787
npx wrangler deploy     # 部署到 Cloudflare
```

## 约束与已知取舍

- 单文件上限 25MB（Workers 免费层限制 + 稳定优先）；GitHub Release 单文件上限更高，但走 Worker 转发不宜太大。
- 私有仓库 = 所有附件默认只有持令牌的 Worker 能取；「公开资源」也是 Worker 换取临时直链后放行，不是 GitHub 原生公开直链。若要真正的游客公开下载，需另建公开仓库。
- 每次上传会复用同一个 Release（`sic-web-files` 标签），附件不断追加，不新建 Release。
