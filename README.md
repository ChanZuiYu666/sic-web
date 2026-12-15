# SIC Web

实验室官网：宣传主页 + 成员登录 + 代码资料库 + 成员聊天，使用 Supabase 作为后端，部署在 GitHub Pages（子路径 `/sic-web/`）。

## 四级权限

| 角色 | 说明 | 能力 |
|---|---|---|
| 游客 guest | 不登录 | 看公开内容 |
| 用户 user | 登录成员 | 上传/下载资料、聊天 |
| 管理员 admin | 管理日常内容 | 用户能力 + 管成员、管资料、审核报名 |
| 最高管理员 super_admin | 全部权限 | 管理员能力 + 删除成员；唯一账号 |

## 本地运行

1. `.env` 填入 Supabase 的 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`（publishable key）和 `VITE_SITE_URL=http://localhost:5173`。
2. 安装依赖并启动：

```
npm install
npm run dev
```

3. 浏览器打开 `http://localhost:5173/`（不能直接双击 HTML 打开）。

PowerShell 若拦截 `npm.ps1`，改用 `npm.cmd run dev` / `npm.cmd run build`。

构建：`npm.cmd run build`（产物在 `dist/`）。

## 页面与权限

| 页面 | 路径 | 可见等级 |
|---|---|---|
| 主页 | `/` | 所有人（登录后出现资料库/聊天/管理导航） |
| 登录 | `/Page/Login/login.html` | 未登录 |
| 招新报名 | `/Page/Join/join.html` | 所有人 |
| 资料库 | `/Page/Resources/resources.html` | 用户及以上 |
| 聊天 | `/Page/Chat/chat.html` | 用户及以上 |
| 管理 | `/Page/Admin/admin.html` | 管理员及以上 |
| 个人主页 | `/Page/Profile/profile.html` | 已登录成员 |

内页有页面级守卫（未登录跳登录页，权限不足跳首页），后端由 Supabase RLS 兜底。

## 目录

- `index.html` — 首页
- `src/tokens.css` — 设计系统（颜色/字号/间距/圆角/动效/明暗主题变量）
- `src/theme.js` — 明暗主题切换
- `src/style.css` / `src/page.css` — 主页 / 内页样式
- `src/auth.js` — 四级权限定义
- `src/guard.js` — 页面级权限守卫
- `src/session.js` — 会话与角色读取
- `src/supabase.js` — 后台连接
- `src/main.js` — 首页逻辑
- `Page/Login|Join|Resources|Chat|Admin|Profile/` — 各功能页
- `public/images/` — 首页图片
- `.github/workflows/deploy.yml` — push 到 master 自动构建并发布 gh-pages

## 说明

- 数据库表、RLS 策略与函数均已在 Supabase 线上项目完成配置，仓库中不再保存 SQL 脚本。
- 详细交接信息（待办、已知坑等）见 `HANDOFF.md`。
