import {defineConfig, devices} from '@playwright/test'

// Another program can hold the usual port, and then not even the Studio tests start.
const harnessUrl = `http://localhost:${process.env.HARNESS_PORT ?? 5179}`

// The real-Studio project needs a Sanity test project and a session token. Without them only
// the harness project runs. See e2e/README.md for the one-time setup.
const studioProjectId = process.env.SANITY_E2E_PROJECT_ID
const studioToken = process.env.SANITY_E2E_SESSION_TOKEN
const studioUrl = process.env.SANITY_E2E_BASE_URL ?? 'http://localhost:3333'
const hasStudio = Boolean(studioProjectId && studioToken)

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', {open: 'never', outputFolder: 'e2e/report'}]],
  use: {trace: 'retain-on-failure', contextOptions: {reducedMotion: 'reduce'}},
  projects: [
    {
      name: 'harness',
      testMatch: /harness\..*spec\.ts/,
      use: {...devices['Desktop Chrome'], baseURL: harnessUrl},
    },
    ...(hasStudio
      ? [
          {
            name: 'studio',
            testMatch: /studio\.spec\.ts/,
            use: {
              ...devices['Desktop Chrome'],
              baseURL: studioUrl,
              // The Studio reads its session token from this localStorage key, which is how
              // Sanity's own plugin e2e suite signs in without a login screen.
              storageState: {
                cookies: [],
                origins: [
                  {
                    origin: studioUrl,
                    localStorage: [
                      {
                        name: `__studio_auth_token_${studioProjectId}`,
                        value: JSON.stringify({token: studioToken, time: new Date().toISOString()}),
                      },
                    ],
                  },
                ],
              },
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: 'pnpm run dev:harness',
      url: harnessUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    ...(hasStudio && !process.env.SANITY_E2E_BASE_URL
      ? [
          {
            command: 'pnpm run dev:studio',
            url: studioUrl,
            env: {
              SANITY_STUDIO_PROJECT_ID: studioProjectId ?? '',
              SANITY_STUDIO_DATASET: process.env.SANITY_E2E_DATASET ?? 'e2e',
            },
            reuseExistingServer: !process.env.CI,
            timeout: 300_000,
          },
        ]
      : []),
  ],
})
