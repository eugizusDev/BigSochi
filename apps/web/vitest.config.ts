import { defineConfig } from 'vitest/config';

// Only the pure lib/ modules are unit-tested here; component behaviour is
// verified against the running app rather than a simulated DOM.
export default defineConfig({
  test: {
    include: ['lib/**/*.test.ts'],
  },
});
