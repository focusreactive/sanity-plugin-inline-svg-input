<!-- One plain sentence on what changes, then "Closes #<n>" when an issue exists. Do not list changed files or test names: the reviewer reads the diff for those. -->

## Why

<!-- The purpose and what went wrong. One line when an issue exists. -->

## Evidence

<!-- A Before and After pair for each "Done when" line or main behaviour change, from the run or screenshot that verified it. For a visible change, attach the `pnpm shots` screenshots at 1440 and 420 wide. Then the checks that ran with their counts. -->

**Before:**

**After:**

Checks: `pnpm lint`, `pnpm test` (N passed), `pnpm build`, `pnpm test:e2e` (N passed)

## Merge danger

**Door:** two-way (a revert undoes it) / one-way (changes stored data or ships a release)
**Breaking for users:** no / yes, and what a user has to change
**Blast radius:**

## Notes for reviewer

<!-- Each choice a reviewer could disagree with and its reason, open problems, steps after the merge (release, changelog), and where to start reading. -->
