# AGENTS.md

Rules for any agent working in this repo. `CLAUDE.md` imports this file. The words used here are defined in `GLOSSARY.md`.

# Project

A Sanity Studio plugin, published on npm as `@focus-reactive/sanity-plugin-inline-svg-input`. It adds an `inlineSvg` schema type: editors upload an SVG file, the document stores the file's text, and the Studio shows a sanitized preview. It also exports two preview components for arrays and frontends.

This repo is public. Never write a client name, a deal name or anything from a private repo into a commit, a file, a branch name, an issue or a pull request.

- `src/index.ts`: the plugin and the public exports. Anything exported here is public API.
- `src/inlineSvgType.ts`: the `inlineSvg` schema type.
- `src/InlineSvgInput.tsx`: the input editors see, its state and what it says under the picture.
- `src/SvgToolbar.tsx`, `src/SvgPicture.tsx`, `src/SvgEditor.tsx`: its bar of tools, its picture with the small sizes, and its edit panel.
- `src/controls.tsx`: the button, tip and menu they share, in the look of the Studio without Sanity UI.
- `src/InlineSvgPreviewItem.tsx`, `src/InlineSvgPreviewComponent.tsx`: the preview item and the preview component.
- `src/svgVisibility.ts`, `src/svgCanvas.ts`: what the drawing looks like on its ground, and when and how its canvas can be trimmed.
- `src/ownIds.ts`: gives the ids of a drawing names of their own before the Studio shows it inline.
- `src/svg.ts`: sanitizing and file reading, shared by all of the above.
- `test/fixtures/`: SVG files the unit and e2e tests share.
- `dev/harness/`: a page that renders the input without a Studio, for Playwright.
- `dev/studio/`: a Studio config for real-Studio tests, which needs a test project.

The base is the `@sanity/plugin-kit` 12 template: ESM only, `@sanity/pkg-utils` builds `dist/`, oxlint and oxfmt with the plugin-kit presets, Studio 6.27+ and React 19.2+ as peers.

# Commands

Run every GitHub Actions job on Blacksmith Ubuntu 24.04 with 2 vCPUs unless it needs 4.

The tooling needs Node 24 (`.nvmrc`). Under Node 22 oxlint refuses its TypeScript config.

| Command                             | What it does                                                               |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `pnpm install`                      | install                                                                    |
| `pnpm lint`                         | oxlint with the plugin-kit rules                                           |
| `pnpm format` / `pnpm format:check` | oxfmt                                                                      |
| `pnpm test`                         | Vitest unit and component tests (jsdom)                                    |
| `pnpm test:e2e`                     | Playwright: the harness always, the Studio when `SANITY_E2E_*` is set      |
| `pnpm shots`                        | only the screenshot tests, PNGs in `e2e/screenshots/` or `SHOTS_DIR`       |
| `pnpm build`                        | `plugin-kit verify-package`, then `pkg-utils build --strict --check`       |
| `pnpm dev:harness`                  | the harness on http://localhost:5179                                       |
| `pnpm dev:studio`                   | the dev Studio on http://localhost:3333 (needs `SANITY_STUDIO_PROJECT_ID`) |
| `node dev/studio/reset.mjs`         | put the test dataset back to a clean state, with the SVG library in it     |

Reset the test dataset with `node dev/studio/reset.mjs` when you start a feature an editor can see, and again before you give the Studio to a person to try, because old test documents hide what the feature does. Do not reset while a person is trying the Studio, because it deletes what they made. If a feature adds a document type or needs an example of its own, add both to `reset.mjs` in the same pull request.

Before calling work done, run `pnpm lint`, `pnpm test` and `pnpm build`. After a change an editor can see, also run `pnpm shots` and look at the 1440 and 420 wide screenshots in both colour schemes. `e2e/README.md` has the one-time setup for real-Studio shots.

# Rules that protect users

- The stored value is the uploaded file's text, unchanged. Changing what gets stored (sanitizing, optimizing, trimming, wrapping it in an object) changes every existing document's shape and every frontend that reads it, so it is a breaking change that needs an issue and a major version.
- Sanitize at every place markup is rendered, through `sanitizeSvg`. Never render a stored value without it, because the stored value can hold a script.
- The public API is what `src/index.ts` exports plus the `inlineSvg` type name. `src/index.test.ts` pins it; when that test fails, the change is breaking.
- Peer dependency ranges and `engines` are public too. Widening is a minor change, narrowing is a major one.
- Do not add `@sanity/ui` back to `dependencies` without a reason in the pull request: the preview component is imported by frontends, and a second copy of Sanity UI with its CSS import would ship to them.

# Coding conventions

- Show editors decimal KB or MB with at most one decimal place, including in warnings. Use the original UTF-8 byte counts for limits and savings. Show the optimized size and both absolute and percentage savings. Use <0.1 for tiny positive amounts.

Reuse SVGs from `test/fixtures/` in tests and manual checks. Double-click `test/fixtures/index.html` to browse offline. Add missing cases there with their purpose, byte count, source and licence. Use original artwork under MIT or verified public domain, CC0, MIT or Apache 2.0 artwork. Keep attribution, sources and licence notices beside the fixtures. Keep active content and external links in `unsafe/` without previews or download links. Keep malformed input and exact byte boundaries inline when the test depends on their construction.

- Full descriptive names, no abbreviations.
- Comment only the why: a browser workaround, a Studio behaviour the code depends on, a bug that could come back.
- Styling uses styled-components and the Studio's `--card-*` CSS variables, so the input follows the Studio theme without importing Sanity UI.
- Write the test first when fixing a bug, and check that it fails without the fix.

# Commit conventions

[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`, lowercase, imperative, no trailing period, 72 characters at most. Explain the why in the body when it is not obvious. A breaking change gets `!` after the type and a `BREAKING CHANGE:` footer. Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `style`. Scopes when they help: `input`, `preview`, `sanitize`, `deps`, `ci`, `e2e`.

# Issues and pull requests

A person reads issues and pull requests for the decisions; an agent does the detail. Write both in plain words and never restate what the code or the diff shows. The templates in `.github/` follow this shape.

Before you start on an issue, list the open pull requests and issues (`gh pr list --state open --json number,title,author,files`, `gh issue list --state open --json number,title,labels`) and read any that touch the same files or feature. If one overlaps, show the person what it covers and the options (build on it, fold into it, wait, or go ahead separately) with your pick before you write code.

Write an issue, which comes before the work, in this order:

- **Title**: the outcome and its reason, in plain words.
- **Why**: what goes wrong today, with one concrete example (a file, a Studio version, a screenshot).
- **The change**: what becomes true, in the editor's or developer's words, plus each decision already made with its reason.
- **Done when**: one check per line that a person can run.
- **Left to the agent**: what the agent decides itself. Leave it out when nothing is.

Write a pull request description, which comes after the work, in this order:

1. One plain sentence on what changes, then `Closes #<n>` when an issue exists. No heading.
2. `## Why`: the purpose and what went wrong. One line when an issue exists.
3. `## Evidence`: a **Before:** and **After:** pair for each "Done when" line or main behaviour change, from the run or screenshot that verified it, then the tests that ran with their counts.
4. `## Merge danger`: **Door:** two-way when a revert undoes the change, one-way when it changes stored data or ships a release nobody can take back; then **Breaking for users:** yes or no, and what a user has to change; then **Blast radius:** what the change can break, in one line.
5. `## Notes for reviewer`: each choice a reviewer could disagree with and its reason, open problems, steps after the merge (a release, a changelog entry), and where to start reading.

Never list the changed files or the test names in a description, because the reviewer reads the diff for those.

## Agent skills

The engineering skills (`tdd`, `codebase-design`, `domain-modeling`, `grilling`, `matt-code-review`) are installed per developer, not vendored into this repo. These files tell them how this repo works.

### Issue tracker

Issues live in this repo's GitHub Issues, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles, unchanged: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context; `GLOSSARY.md` is the glossary. See `docs/agents/domain.md`.
