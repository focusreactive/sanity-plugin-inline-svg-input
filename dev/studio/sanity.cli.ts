import {defineCliConfig} from 'sanity/cli'

// Only ever point this at a throwaway test project and dataset: the Studio e2e spec creates
// draft documents in it. See e2e/README.md.
export default defineCliConfig({
  api: {
    projectId: process.env.SANITY_STUDIO_PROJECT_ID ?? 'e2e-unset',
    dataset: process.env.SANITY_STUDIO_DATASET ?? 'e2e',
  },
  server: {port: 3333},
})
