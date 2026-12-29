# From an issue to a reviewed draft

**Start.** Open a public issue as a maintainer. Describe what goes wrong, give a fixture and list checks an editor can repeat. Add `factory`. It is separate from the `ready-for-agent` triage label, so sorting tickets never starts a run. Both the author and the person adding the label need write access. For an outside report, copy the agreed task into a maintainer issue. Keep private details out of issues, answers and examples. Anyone can download the evidence. Copy paths from artifacts because posted reports escape bot commands and punctuation.

**Answer.** The planner posts a plan, asks a question or explains why it stopped. Reply to a question in a new issue comment, for example `1 b, drop 3`. This picks B for question 1 and reverses assumption 3. Use only letters, optional question numbers and `drop N`, separated by commas. A single `B`, `1. b` and `1) B.` work too. A maintainer reply that cannot be read while a question is open gets a short note back. The next plan uses the issue as it stood when labelled and the saved questions and answers. Edits do nothing. Only ASK accepts replies. PLAN builds immediately. To revise PLAN or STOP, cancel any active run, update the issue and reapply the label. Answer within 14 days while the label is on. After expiry, update the issue with your decisions and remove and reapply the label.

One run per issue works at a time. A second start waits, and a newer one replaces the one waiting.

**Stop.** Cancel the active Issue factory run in Actions and remove the label to stop further answers. Close an unwanted draft yourself. A person reviews CI, the release choice and the screenshots and merges. After a hand-back, open the linked run and read build.md or the last review and checks before restarting.

## What runs

Opus plans, Sonnet builds and a fresh Opus reviews, all at high effort. A separate runner executes formatting checks, lint, tests, build and the Playwright editor tasks without network access. Playwright starts `pnpm dev:harness`. `pnpm shots` captures light and dark at 1440 and 420. The reviewer first records what the screenshots and controls show without the builder's notes. A second pass checks the patch and rationale. The browser follows scripted interactions. A still cannot establish motion.

The PR headings and the release line are checked when the build ends, before the harness and review are paid for. A file the formatter cannot parse goes on to the harness, whose format check hands the message to the repair round. Each check has four minutes.

The builder has no shell, so lint and test errors only show up in the harness. A repair gets up to two more rounds with the reproduction and regression check. Three failed reviews stop the run. Only a passing draft gets published. Its release line gives a reason for current, next or none. The screenshots live on a separate evidence branch so keep that branch while the links matter.

## Change a prompt

Edit the relevant file in [prompts](prompts). Preserve the first-line verdicts and the PR headings. Run `node --test factory/*.test.mjs`, `actionlint` and the repo checks. For a local trial in an isolated Linux VM with no private files and a disposable checkout with its own `.git`, set `FACTORY_DIR` to an absolute scratch directory outside the checkout containing `issue.md`. Run `node factory/agent.mjs plan`, then replace `plan` with `build` after PLAN, which also writes `change.patch`. Run `bash factory/check.sh` with Docker and the same Node and pnpm setup as the workflow and run `review`.

## Boundaries

Fixed steps check current permissions, post comments, validate regular text changes under src, test and e2e, push and open the draft. Agent instruction files, package manifests, tool configs and hidden files are refused at any depth. Agent jobs have read access limited to the checkout, no shell or MCP tools and no saved checkout credentials. A report or patch that holds the Claude token, plain or base64, is discarded. Proposed code runs separately without the Claude credential, in a throwaway copy of the checkout. Only the publisher can push. Use the `factory` label, created once with `gh label create factory`, and the CLAUDE_CODE_OAUTH_TOKEN repository secret. Keep Actions permission to create pull requests enabled. If draft creation fails after the push, check the factory and evidence branches before retrying. The repository token can create drafts and [dispatch CI](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow). GitHub may ask for approval of extra pull request runs.

The harness needs no database, hosted preview or test login. [Standard public runners](https://docs.github.com/en/actions/concepts/billing-and-usage) have no compute charge. The existing seat and three-round cap keep this small enough to skip a spend report and a separate GitHub App.
