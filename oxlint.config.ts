import sanityPluginKitOxlint from '@sanity/plugin-kit/oxlint'
import {defineConfig} from 'oxlint'

export default defineConfig({
  extends: [sanityPluginKitOxlint],
  overrides: [
    {
      // Tests hand the input partial Studio props and read DOM nodes they just rendered.
      files: ['src/**/*.test.{ts,tsx}', 'e2e/**', 'dev/**'],
      rules: {'typescript/no-unsafe-type-assertion': 'off'},
    },
  ],
})
