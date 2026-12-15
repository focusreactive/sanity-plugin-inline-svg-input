import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // styled-components appends text nodes to <style> outside production, and jsdom reparses
    // the stylesheet on each one; the production path keeps mounts fast. Sanity's plugins
    // monorepo sets the same flag.
    env: {SC_DISABLE_SPEEDY: 'false'},
  },
})
