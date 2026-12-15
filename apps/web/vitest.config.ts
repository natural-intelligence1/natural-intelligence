import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/*
 * Two kinds of test live in this app and they need different environments.
 *
 *   lib/**  — pure modules. Node, no DOM.
 *   app/**  — React hooks and components. jsdom.
 *
 * The include list used to be lib tests alone, which quietly left
 * app/dashboard/intake/hooks/useIntakeAnswers.test.tsx running nowhere: it was
 * on disk, it looked like coverage, and it had never executed once. The gate now
 * fails when a test file is not collected, so narrowing this again is loud.
 */
export default defineConfig({
  // The app resolves @/ through tsconfig paths; vitest does not read those, so
  // a lib module importing a sibling by @/ failed to load and the suite
  // collected ZERO tests. The run still reported a failure, but a suite that
  // cannot even be imported is worth preventing outright.
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '') },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'app/**/*.test.ts', 'app/**/*.test.tsx'],
    environmentMatchGlobs: [['app/**/*.test.tsx', 'jsdom']],
  },
})
