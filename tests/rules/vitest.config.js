import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Firestore rules tests. Run only inside the emulator (see tests/rules/README.md).
export default defineConfig({
  test: {
    root: fileURLToPath(new URL('../..', import.meta.url)),
    environment: 'node',
    include: ['tests/rules/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
