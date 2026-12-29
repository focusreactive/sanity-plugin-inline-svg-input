# Triage labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                      |
| -------------------------- | -------------------- | -------------------------------------------- |
| `needs-triage`             | `needs-triage`       | A maintainer needs to evaluate this issue    |
| `needs-info`               | `needs-info`         | Waiting on the reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an agent to build |
| `ready-for-human`          | `ready-for-human`    | Needs a person to build it                   |
| `wontfix`                  | `wontfix`            | Will not be actioned                         |

When a skill mentions a role (for example "apply the agent-ready triage label"), use the matching label string from this table. The issue templates apply `needs-triage` to every new issue.

None of these starts automation. The [issue factory](../../factory/README.md) starts on its own `factory` label, which uses the Claude seat and can open a public draft. A maintainer creates any missing labels once with `gh label create`.
