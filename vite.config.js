import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  appType: 'mpa', // 없는 주소는 허브 대신 404
  build: {
    rolldownOptions: {
      // index.html이 없는 게임 폴더는 빌드가 실패해 누락이 드러난다
      input: [
        'index.html',
        ...readdirSync('games', { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => `games/${d.name}/index.html`),
      ],
    },
  },
});
