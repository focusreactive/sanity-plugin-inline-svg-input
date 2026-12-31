# From an issue to a reviewed draft

**Start.** An issue from the team starts when a maintainer adds the `factory` label. An issue from anybody else goes through the judge first, see below.

Open a public issue as a maintainer. Describe what goes wrong, give a fixture and list checks an editor can repeat. Add `factory`. It is separate from the `ready-for-agent` triage label, so sorting tickets never starts a run. The person adding the label needs write access. Keep private details out of issues, answers and examples. Anyone can download the evidence. Copy paths from artifacts because posted reports escape bot commands and punctuation.

**Answer.** The planner posts a plan, asks a question or explains why it stopped. A question mentions the author of the issue. The author or a maintainer replies in a new comment, for example `1 b, drop 3`. This picks B for question 1 and reverses assumption 3. Use only letters, optional question numbers and `drop N`, separated by commas. A single `B`, `1. b` and `1) B.` work too. The first reply that cannot be read gets a short note back. The next plan uses the issue as it stood when labelled and the saved questions and answers. On a team issue edits do nothing. Only ASK accepts replies. PLAN builds immediately. To revise PLAN or STOP, cancel any active run, update the issue and reapply the label. After 14 days without an answer the factory posts one reminder. A later answer still works for 90 days while the label is on. After that, update the issue with your decisions and remove and reapply the label.

One run per issue works at a time and the others wait in line. That uses `queue: max`, which actionlint 1.7 does not know yet and reports.

**Stop.** Cancel the active Issue factory run in Actions and remove the label to stop further answers. Close an unwanted draft yourself. A person reviews CI, the release choice and the screenshots and merges. After a hand-back, open the linked run and read build.md or the last review and checks before restarting.

## Issues from the community

A judge reads every new or edited issue from a person without write access and picks one reason from a fixed list ([prompts/judge.md](prompts/judge.md)). It has no tools, and only its one-line verdict leaves its job.

- **Go** adds `factory` and starts the run. It ends at a draft, like every run.
- **Wait** posts one comment and adds `needs-triage`. A maintainer who agrees with the issue adds `factory`. If the text changed less than ten minutes before the label, or after it, the label does nothing and a comment asks to read it again.
- **An edit** goes back to the judge until a draft exists. A run always works on the text that was judged or approved, as GitHub shows it to a reader, without links and pictures. SVG code in an issue needs a code block, or neither a reader nor the agents see it.
- **Questions** can be answered by the author and by maintainers, with option letters only. Everybody else gets one friendly reply, up to ten in one issue. After three rounds of questions the team takes over.
- **Limits** for the last 24 hours, in [community.mjs](community.mjs): the judge reads 3 texts from one person and 12 in all, starts 1 run for one person and 4 in all, and 1 build for one person and 3 in all. Runs a maintainer starts do not count. Four people can still use up a day.
- **Drafts** from these issues start no CI, because CI runs the proposed code with a network. Read the whole diff before you check out the branch or approve its workflows. The checks and the pictures come from the proposed code, so a hostile test can fake its own result. The Claude review skips factory branches, because it has more rights than the factory's own reviewer.

The judge can be fooled, so nothing behind it trusts the issue. Everything the factory says in its own name is in [texts.mjs](texts.mjs). Security reports go to [private reporting](https://github.com/focusreactive/sanity-plugin-inline-svg-input/security/advisories/new), which a maintainer turns on once in the repository settings.

The reminder job runs every morning. GitHub pauses scheduled jobs in a repository without commits for 60 days.

## What runs

Opus plans, Sonnet builds and a fresh Opus reviews, all at high effort. A separate runner executes formatting checks, lint, tests, build and the Playwright editor tasks without network access. Playwright starts `pnpm dev:harness`. `pnpm shots` captures light and dark at 1440 and 420. The review first checks the title and option examples. If those pass, the reviewer records what the screenshots and controls show without the builder's notes. A second pass checks the patch and rationale. The browser follows scripted interactions. A still cannot establish motion.

Each draft gets a scoped title describing the outcome. A missing or generic title goes back for repair. After three rounds the team takes over. The publisher checks the title again before pushing and uses it for the commit and the draft.

For a new or changed option, look in **Inline SVG test** for a field with the option enabled. The README gives its effect, default and an example. The builder lists the option keys in its report. The reviewer checks them against the source, including when the list says none. An ordinary fix or test needs no examples.

The PR headings and the release line are checked when the build ends, before the harness and review are paid for. A source or test file the formatter cannot parse goes on to the harness, whose format check hands the message to the repair round. Each check has four minutes.

The builder has no shell, so lint and test errors only show up in the harness. A repair gets up to two more rounds with the reproduction and regression check. Three failed reviews stop the run. Only a passing draft gets published. Its release line gives a reason for current, next or none. The screenshots live on a separate evidence branch so keep that branch while the links matter.

## Change a prompt

Edit the relevant file in [prompts](prompts). Preserve the first-line verdicts and the PR headings. Run `node --test factory/*.test.mjs`, `actionlint` and the repo checks. For a local trial in an isolated Linux VM with no private files and a disposable checkout with its own `.git`, set `FACTORY_DIR` to an absolute scratch directory outside the checkout containing `issue.md`. Run `node factory/agent.mjs plan`, then replace `plan` with `build` after PLAN, which also writes `change.patch`. Run `bash factory/check.sh` with Docker and the same Node and pnpm setup as the workflow and run `review`.

## Boundaries

Fixed steps check current permissions, post comments, validate regular text changes under src, test and e2e, push and open the draft. Only two additional paths accept edits. The builder and publisher check the literal field in `dev/studio/sanity.config.ts` and the plain paragraph in `README.md` against the [example templates](prompts/build.md). Other edits there stop the run. Agent instructions, package manifests, other tool configs and hidden files remain off limits. Agent jobs have read access limited to the checkout, no shell or MCP tools and no saved checkout credentials. A report or patch that holds the Claude token, plain or base64, is discarded. Proposed code runs separately without the Claude credential, in a throwaway copy of the checkout. Only the publisher can push. Use the `factory` label, created once with `gh label create factory`, and the CLAUDE_CODE_OAUTH_TOKEN repository secret. Keep Actions permission to create pull requests enabled. If draft creation fails after the push, check the factory and evidence branches before retrying. The repository token can create drafts and [dispatch CI](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow). GitHub may ask for approval of extra pull request runs.

The harness needs no database, hosted preview or test login. [Standard public runners](https://docs.github.com/en/actions/concepts/billing-and-usage) have no compute charge. The existing seat and three-round cap keep this small enough to skip a spend report and a separate GitHub App.
