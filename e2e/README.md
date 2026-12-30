# End-to-end tests

Two Playwright projects live here.

- `harness` renders the plugin's input and previews inside Sanity UI v4 cards, without a Studio and without a login. It runs everywhere, including CI.
- `studio` runs the same upload inside a real Sanity Studio (`dev/studio`). It only exists when the variables below are set.

Both need Node 24 and the Chromium build Playwright pins:

```sh
pnpm exec playwright install chromium
pnpm test:e2e            # every project that can run
pnpm shots               # only the screenshot tests
SHOTS_DIR=/some/folder pnpm shots   # write the PNGs somewhere else
```

The harness uses port 5179. If another program holds it, set `HARNESS_PORT` to a free one, for the Studio tests too.

Screenshots land in `e2e/screenshots/` by default (ignored by git). They are for a person to look at, not compared against a baseline.

## One-time setup for real-Studio shots

The Studio needs a signed-in user, which an agent cannot get on its own. Someone with access to the Sanity organisation does this once:

1. Create a separate Sanity project for tests only (free plan is enough), with a dataset named `e2e`. Never use a production project or dataset: every run creates draft documents.
2. In that project's API settings, add `http://localhost:3333` as a CORS origin with credentials allowed.
3. Create an API token with the Editor role on that project.
4. Put three values where the test run can read them (a local env file that git ignores, or CI secrets):

   | Variable                   | Value                 |
   | -------------------------- | --------------------- |
   | `SANITY_E2E_PROJECT_ID`    | the test project's id |
   | `SANITY_E2E_DATASET`       | `e2e`                 |
   | `SANITY_E2E_SESSION_TOKEN` | the Editor token      |

With those set, `pnpm test:e2e` starts `dev/studio` on port 3333, signs in by writing the token to the Studio's `__studio_auth_token_<projectId>` localStorage key (the way Sanity's own plugin e2e suite does), and takes `studio-*.png` shots at 1440 and 420 wide in light and dark.

To try the dev Studio by hand: `SANITY_STUDIO_PROJECT_ID=<id> SANITY_STUDIO_DATASET=e2e pnpm dev:studio`.

To put the test dataset back to a clean state, run `node dev/studio/reset.mjs` with the same three variables. It deletes every test document, drafts included, and adds each drawing from `test/fixtures/`, one shared SVG and two pages that use it, and three **Field widths** documents. Those show one drawing in a wide field and in two narrow ones, with every option on.
