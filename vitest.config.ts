import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  // Same '@/' alias as tsconfig, so route handlers can be tested directly.
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
    },
  },
});
