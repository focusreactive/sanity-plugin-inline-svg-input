import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'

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

// Characters a reader cannot see. No proposed file may hold one either.
export const invisible = /[\p{Cf}\p{DI}]/u

export function clean(text) {
  return text
    .normalize('NFC')
    .replaceAll('\r\n', '\n')
    .replace(new RegExp(invisible, 'gu'), '')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .replace(/\b(?:[a-z][a-z\d+.-]{1,20}:\/\/|www\.)[^\s<>"'`)\]]+/gi, (link) =>
      /^http:\/\/www\.w3\.org\/[\w/#.-]*$/.test(link) ? link : '[link removed]',
    )
}

export const fingerprint = (issue) =>
  createHash('sha256')
    .update(JSON.stringify([issue.title, issue.body ?? '']))
    .digest('hex')

// Agents get the text as GitHub shows it to a person, because Markdown has many ways to hide a
// line that only a machine would read. Undefined means the issue has changed since the event.
export function snapshot(issue) {
  const [shown] = lines(
    gh([
      'api',
      'repos/{owner}/{repo}/issues/' + issue.number,
      '-H',
      'Accept: application/vnd.github.full+json',
      '--jq',
      '{title,body,text:.body_text}',
    ]),
  )
  if (fingerprint(shown) !== fingerprint(issue)) return undefined
  return clean(shown.title) + '\n\n' + clean(shown.text ?? '')
}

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

function eventRuns(...filter) {
  const runs = []
  // GitHub lists at most 1000, so a list that long may leave some out.
  for (let page = 1; page <= 10; page += 1) {
    const found = lines(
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
        ...filter,
        '--jq',
        '[.workflow_runs[]|{number:.run_number,title:.display_title,id:.actor.id,login:.actor.login}]',
      ]),
    )
    runs.push(...found)
    if (found.length < 100) break
  }
  const earlier = runs.filter(
    (run) =>
      run.number < Number(process.env.GITHUB_RUN_NUMBER) &&
      /^Factory issue \d+ (opened|edited)$/.test(run.title),
  )
  return {earlier, isFull: runs.length >= 1000}
}

// Every run is in GitHub's own list with a rising number, so runs that start together still agree
// on who came first, and nobody can remove an entry.
export function judgedToday(sender, canWrite) {
  const own = eventRuns('-f', 'actor=' + sender.login).earlier.length
  if (own >= limits.judged.person) return {person: own, everybody: 0}
  const {earlier, isFull} = eventRuns()
  // More than 1000 in a day is a flood. Then nobody is judged, and the team can still start runs.
  if (isFull) return {person: own, everybody: Infinity}
  const people = Map.groupBy(earlier, (run) => run.id)
  let everybody = 0
  for (const runs of people.values()) {
    if (everybody >= limits.judged.everybody) break
    // One person's many edits use up only that person's share.
    if (!canWrite(runs[0].login)) everybody += Math.min(runs.length, limits.judged.person)
  }
  return {person: Math.max(own, people.get(sender.id)?.length ?? 0), everybody}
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
