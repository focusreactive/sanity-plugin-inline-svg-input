import {execFileSync} from 'node:child_process'

// Limits for issues from people without write access. All counts cover the last 24 hours.
export const limits = {
  // Texts the judge reads, new issues and edits together.
  judged: {person: 3, everybody: 12},
  // Runs the judge may start.
  go: {person: 1, everybody: 4},
  // Builds, the expensive part, counted again because old questions can all be answered on one day.
  plan: {person: 1, everybody: 3},
  questions: 3,
  characters: 12000,
}

const day = 86400000
export const since = () => new Date(Date.now() - day).toISOString().replace(/\.\d+Z$/, 'Z')

export function gh(args, input) {
  return execFileSync('gh', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 2 ** 23,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
}

const lines = (output) =>
  output
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => JSON.parse(line))

// Only the bot's own comments leave gh, so a flood of long comments cannot fill the buffer.
export function botComments(path) {
  const query =
    '[.[]|select(.user.login=="github-actions[bot]")|{id,body,created_at,user:{login:.user.login}}]'
  return lines(gh(['api', '--paginate', path, '--jq', query]))
}

export const issueComments = (issue) =>
  botComments('repos/{owner}/{repo}/issues/' + issue + '/comments?per_page=100')

export const isBot = (comment) => comment.user.login === 'github-actions[bot]'

export function mark(comment) {
  const match = /<!-- factory-([a-z]+)(?::([\w-]+))? -->\s*$/.exec(comment.body)
  return match && isBot(comment)
    ? {id: comment.id, kind: match[1], value: match[2], at: comment.created_at}
    : undefined
}

// The last of these comments says where the issue stands. Reminders and side replies do not count.
const states = new Set(['go', 'wait', 'ask', 'plan', 'draft', 'stop'])
export const marks = (comments) => comments.map(mark).filter(Boolean)
export const state = (comments) => marks(comments).findLast((one) => states.has(one.kind))

// GitHub shows a reader none of this, so a person who approves an issue would not know that the
// agents see it. Links go too: no agent can open one and none should repeat one.
export function clean(text) {
  return (
    text
      .normalize('NFC')
      .replaceAll('\r\n', '\n')
      .replace(/[\p{Cf}\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/gu, '')
      .replace(/[^\P{Cc}\n\t]/gu, '')
      .replace(/<!--[\s\S]*?(?:-->|$)/g, '[hidden comment removed]')
      .replace(/^ {0,3}\[[^\]\n]+\]:.*$/gm, '[link removed]')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '[image removed]')
      // Only a target that looks like an address, because items[0](event) is code.
      .replace(/\[([^\]]*)\]\([^)]*[/:.#][^)]*\)/g, '$1 [link removed]')
      .replace(/\b(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"'`)\]]+/gi, (link) =>
        /^http:\/\/www\.w3\.org\/[\w/#.-]*$/.test(link) ? link : '[link removed]',
      )
  )
}

export const snapshot = (issue) => clean(issue.title) + '\n\n' + clean(issue.body ?? '')

export function community(event, {canWrite, comments, judged}) {
  const {issue, sender} = event
  if (
    !['opened', 'edited'].includes(event.action) ||
    (event.action === 'edited' && !event.changes?.title && !event.changes?.body) ||
    issue.pull_request ||
    issue.state !== 'open' ||
    sender.type === 'Bot' ||
    canWrite(issue.user.login) ||
    state(comments())?.kind === 'draft'
  )
    return 'ignore'
  const {person, everybody} = judged()
  // One comment for the first text over a person's limit, then silence.
  if (person > limits.judged.person) return 'ignore'
  if (person === limits.judged.person || everybody >= limits.judged.everybody) return 'limit'
  if (issue.title.length + (issue.body ?? '').length > limits.characters) return 'long'
  return 'judge'
}

// Every run is in GitHub's own list with a rising number, so runs that start together still agree
// on who came first, and nobody can remove an entry.
export function judgedToday(sender, canWrite) {
  const runs = []
  for (let page = 1; page <= 10; page += 1) {
    const [{total, found}] = lines(
      gh([
        'api',
        '--method',
        'GET',
        'repos/{owner}/{repo}/actions/workflows/factory.yml/runs',
        '-f',
        'event=issues',
        '-f',
        'created=>=' + since(),
        '-F',
        'per_page=100',
        '-F',
        'page=' + page,
        '--jq',
        '{total:.total_count,found:[.workflow_runs[]|{number:.run_number,title:.display_title,id:.actor.id,login:.actor.login}]}',
      ]),
    )
    // GitHub lists at most 1000. More than that in a day is a flood.
    if (total > 1000) return {person: Infinity, everybody: Infinity}
    runs.push(...found)
    if (found.length < 100) break
  }
  const earlier = runs.filter(
    (run) =>
      run.number < Number(process.env.GITHUB_RUN_NUMBER) &&
      /^Factory issue \d+ (opened|edited)$/.test(run.title),
  )
  const people = new Map(earlier.map((run) => [run.login, run.id]))
  if (people.size > 30) return {person: Infinity, everybody: Infinity}
  const outside = new Set([...people.keys()].filter((login) => !canWrite(login)))
  return {
    person: earlier.filter((run) => run.id === sender.id).length,
    everybody: earlier.filter((run) => outside.has(run.login)).length,
  }
}

// How many of today's marks of this kind came before the given comment.
export function used(kind, person, before = Infinity) {
  const start = since()
  const today = marks(
    botComments('repos/{owner}/{repo}/issues/comments?per_page=100&since=' + start),
  ).filter((one) => one.kind === kind && one.value && one.at >= start && one.id < before)
  return {
    person: today.filter((one) => one.value === String(person)).length,
    everybody: today.length,
  }
}

export const isOver = (count, limit) =>
  count.person >= limit.person || count.everybody >= limit.everybody
