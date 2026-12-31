import { defineConfig } from 'vite';

// GitHub 업로드 크기 제한 때문에 자산(base64)을 여러 청크로 나눠 빌드
export default defineConfig({
  base: './',
  build: {
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('src/assets/bgm')) return 'assets-bgm';
          if (id.includes('src/assets/')) {
            const name = id.split('src/assets/')[1];
            const first = name.charCodeAt(0);
            return `assets-${first % 4}`;
          }
          if (id.includes('node_modules/phaser')) return 'phaser';
          return undefined;
        },
      },
    },
  },
});
