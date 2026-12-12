import { defineConfig } from 'vite';

const base = process.env.VITE_BASE_PATH || '/';

// 构建到子路径（/sic-web/）时，把 HTML 里手写的绝对路径 href="/xxx" 自动加上前缀，
// 否则首页导航/登录等链接会指向域名根目录导致 404。本地开发 base='/' 时不改。
function prefixHtmlLinks() {
  return {
    name: 'prefix-html-links',
    transformIndexHtml(html) {
      if (base === '/') return html;
      // 只处理 <a href="/...">，不动 <link>/<script>（那些 Vite 已自动加过 base）
      return html.replace(/<a([^>]*?)href="\/(?!\/)/g, `<a$1href="${base}`);
    },
  };
}

export default defineConfig({
  // GitHub Pages 项目站点地址是 /sic-web/，资源路径要带这个前缀；
  // 本地开发设为 '/'。通过环境变量区分：CI 构建时注入 VITE_BASE_PATH=/sic-web/。
  base,
  plugins: [prefixHtmlLinks()],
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
