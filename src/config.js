// API（Cloudflare Worker）地址。本地开发默认 http://localhost:8787，
// 部署后在 .env 里用 VITE_API_BASE 覆盖为 https://sic-web-api.<账号>.workers.dev。
export const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8787').replace(/\/$/, '');
