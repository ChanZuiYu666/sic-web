import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages 项目站点地址是 /sic-web/，资源路径要带这个前缀；
  // 本地开发设为 '/'。通过环境变量区分：CI 构建时注入 VITE_BASE_PATH=/sic-web/。
  base: process.env.VITE_BASE_PATH || '/',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        login: 'Page/Login/login.html',
        resources: 'Page/Resources/resources.html',
        chat: 'Page/Chat/chat.html',
        admin: 'Page/Admin/admin.html',
      },
    },
  },
});
