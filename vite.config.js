import { defineConfig } from 'vite';

export default defineConfig({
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
