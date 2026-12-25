import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react()],
  // .tools には Node.js 本体があるため、テスト対象を src に限る
  test: { include: ['src/**/*.test.ts'] },
});
