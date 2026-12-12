# SIC Web

实验室官网：宣传主页 + 成员登录 + 四级权限。

## 四级权限

| 角色 | 说明 | 能力 |
|---|---|---|
| 游客 guest | 不登录 | 看公开内容 |
| 用户 user | 登录成员 | 上传/下载资料、聊天 |
| 管理员 admin | 管理日常内容 | 用户能力 + 管成员、管资料 |
| 最高管理员 super_admin | 全部权限 | 管理员能力 + 删库/重置/改密钥、提升他人为管理员 |

## 本地跑起来（还差一步：Supabase 配置）

代码已写好，但登录要连真后台，必须先建 Supabase 项目：

1. 去 supabase.com 注册（免费），新建一个项目，区域选离你近的。
2. 进项目 → Settings → API，复制 `Project URL` 和 `anon public` key。
3. 把 `.env.example` 复制成 `.env`，填入：

```
VITE_SUPABASE_URL=你的Project URL
VITE_SUPABASE_ANON_KEY=你的anon public key
VITE_SITE_URL=http://你的本地地址
```

4. 进项目 → SQL Editor，把 `schema.sql` 全文粘贴进去运行。
5. 在 Authentication → Providers 确认 Email 开启；在 Authentication → Users 用 `Add user` 手动添加第一个账号（邀请制，不开放注册）。
6. 把第一个账号设为最高管理员：在 SQL Editor 执行（把邮箱换成你的）：

```sql
update public.profiles set role = 'super_admin'
where id = (select id from auth.users where email = '你的邮箱');
```

7. 安装依赖并启动：

```
npm install
npm run dev
```

构建：`npm run build`（产物在 `dist/`）。

## 环境说明

本机是 ARM64 Windows 且缺 VC++ 运行库，原生 rollup 会报 DLL 错误。这是本机环境问题，不影响部署（Cloudflare Pages 是 Linux）。若本机要构建，临时在 `package.json` 加：

```json
"overrides": { "rollup": "npm:@rollup/wasm-node@4.70.2" }
```

然后删掉 `node_modules` 和 `package-lock.json` 重新 `npm install` 即可。部署前删掉这个 override。

## 页面与权限

| 页面 | 路径 | 可见等级 |
|---|---|---|
| 主页 | `/` | 所有人（游客可见公开内容） |
| 登录 | `/Page/Login/login.html` | 未登录 |
| 资料库 | `/Page/Resources/resources.html` | 用户及以上 |
| 聊天 | `/Page/Chat/chat.html` | 用户及以上 |
| 管理 | `/Page/Admin/admin.html` | 管理员及以上 |

内页有页面级守卫（未登录跳登录页，权限不足跳首页），后端还要靠 RLS 兜底。

## 目录

- `src/tokens.css` — 设计系统（颜色/字号/间距/圆角/动效），改这里全站生效
- `src/style.css` / `src/page.css` — 主页 / 内页样式
- `src/auth.js` — 四级权限定义
- `src/guard.js` — 页面级权限守卫
- `src/session.js` — 会话与角色读取
- `src/supabase.js` — 后台连接
- `Page/Login|Resources|Chat|Admin/` — 各功能页
- `schema.sql` — 数据库表 + RLS 权限
