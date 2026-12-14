# Domain docs

How the engineering skills should use this repo's domain documentation.

## Before exploring, read these

- **`GLOSSARY.md`**: the words this plugin uses (stored value, sanitize, input, preview item, preview component, harness). Read it before naming anything new.
- **`AGENTS.md`**: the rules that protect users, above all that the stored value is never changed on save and that every render sanitizes.
- **`docs/adr/`**: decisions, once there are any. Read the ones that touch the area you work in.

If any of these do not exist, proceed silently. The `domain-modeling` skill creates them when a term or a decision actually gets resolved.

## File structure

This is a single-context repo:

- `AGENTS.md`: the agent rules; `CLAUDE.md` imports it
- `GLOSSARY.md`: the glossary
- `docs/agents/`: this file, `issue-tracker.md`, `triage-labels.md`
- `docs/adr/`: decisions, created when the first one is recorded
- `src/`: the plugin

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a test name), use the term as `GLOSSARY.md` defines it. If the concept is not there yet, either you are inventing language the project does not use (reconsider) or there is a real gap (note it for `domain-modeling`).

## Flag conflicts

If your output contradicts an ADR or a rule in `AGENTS.md` under "Rules that protect users", say so explicitly instead of overriding it silently.
