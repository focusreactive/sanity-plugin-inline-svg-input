// Every sentence the factory posts under its own name. Agents choose a reason by its short
// name and never write these comments, so an issue cannot make the bot say something else.

const team = 'A person on our team looks at it before anything starts.'

export const go = {
  bug: 'Thanks for the report! This looks like a clear bug, so our agents start on it now. If they need a decision from you, they ask here. A person on our team reviews the result before anything is merged.',
  small:
    'Thanks for the idea! It is small and clear, so our agents start on it now. If they need a decision from you, they ask here. A person on our team reviews the result before anything is merged.',
}

export const wait = {
  'stored-value': `Thanks for opening this! It could change what is saved in existing documents. ${team}`,
  'public-api': `Thanks for opening this! It could change code that other projects already use. ${team}`,
  'dependency': `Thanks for opening this! It could need a new package or a change to how the plugin is built. ${team}`,
  'scope': `Thanks for opening this! It goes beyond what the plugin does today. ${team}`,
  'large': `Thanks for opening this! It is bigger than our agents can take on in one go. ${team}`,
  'unclear': `Thanks for opening this! We could not tell what should change. You can edit the issue and add the steps, the versions and what you expected. ${team}`,
  'question':
    'Thanks for asking! This looks like a question and not a change. The README may already have the answer. If not, a person on our team replies here.',
  'long':
    'Thanks for opening this! The text is longer than our agents can read. You can edit the issue and make it shorter. A person on our team can also pick it up as it is.',
  'unsure': `Thanks for opening this! ${team}`,
  'security': (repository) =>
    `Thanks for letting us know! Please add no details here, because everybody can read this page. Send them to us privately: https://github.com/${repository}/security/advisories/new`,
  'limit':
    'Thanks for opening this! Our agents have done all they can for today. A person on our team can still start it by hand.',
}

export const ask = (login) => `@${login}, the agents need your decision before they go on.`

export const askEnd =
  'Reply in a new comment with the letters you pick, for example “1 b, 2 a”. Only the person who opened this issue or our team can answer.'

export const reply = {
  other:
    'Thanks for joining in! The agents are waiting for the person who opened this issue, and only they can answer here. If you see the same problem, a 👍 on the issue helps us. If yours is different, please open your own issue.',
  unread:
    'I could not read that answer, so nothing started. Please reply with the letters you pick, for example “1 b, 2 a”.',
  changed:
    'The text of this issue changed shortly before the label or after it, so nothing started. Please read it once more, then remove the `factory` label and add it again.',
  restart:
    'The saved work behind this question cannot be used any more. Please add your decision to the issue text. A person on our team then removes the `factory` label and adds it again.',
}

export const paused =
  'No answer for two weeks, so the agents stopped waiting. Your answer is still welcome: reply with the letters you pick and they go on.'

export const building =
  'The plan is ready and the agents are building it now. The result comes as a draft that a person on our team reviews.'

export const manyQuestions =
  'The agents asked three times and still have open questions. A person on our team takes over from here.'

export const draft = (link) =>
  `A draft is ready: ${link}\n\nA person on our team reviews it and decides what happens next.`

export const stopped = (stage, run) =>
  `The agents stopped at this step: ${stage}. A person on our team has to look at it. The reports are here: ${run}\n\nFor our team: resolve the cause, then remove the \`factory\` label and add it again.`

export const communityWarning =
  '> **From a community issue.** Read the whole diff before you check it out, run its tests or approve its workflows, because each of these runs the proposed code. CI has not started by itself. The checks and pictures below come from the proposed code, in a container without network.'
