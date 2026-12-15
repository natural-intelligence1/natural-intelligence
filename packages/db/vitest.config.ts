import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Withdraws a Production database URL before any suite reads it, so the
    // thirty service-role suites skip instead of writing to the live clinical
    // database. See src/testing/productionGuard.ts for why that was possible.
    setupFiles: ['src/testing/setup.ts'],
  },
})
