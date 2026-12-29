import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

export function pendingQuestion(event, canWrite, comments) {
  if (
    event.action !== 'created' ||
    event.comment.user.type === 'Bot' ||
    event.issue.pull_request ||
    event.issue.state !== 'open' ||
    !event.issue.labels.some((label) => label.name === 'ready-for-agent') ||
    !canWrite(event.comment.user.login) ||
    !event.comment.body
      .split(/[,\n]/)
      .every((part) => /^(?:\d+\s*)?[a-z]$|^drop\s+\d+$/i.test(part.trim()))
  )
    return undefined
  const latest = comments().findLast(
    (comment) =>
      comment.user.login === 'github-actions[bot]' &&
      /<!-- factory-(ask:\d+|plan) -->\s*$/.test(comment.body),
  )
  return latest && latest.id < event.comment.id
    ? latest.body.match(/<!-- factory-ask:(\d+) -->\s*$/)?.[1]
    : undefined
}

export function questionFor(event, canWrite) {
  return pendingQuestion(event, canWrite, () =>
    JSON.parse(
      execFileSync(
        'gh',
        [
          'api',
          '--paginate',
          '--slurp',
          'repos/{owner}/{repo}/issues/' + event.issue.number + '/comments?per_page=100',
        ],
        {maxBuffer: 8000000},
      ),
    ).flat(),
  )
}

export function resume(event, canWrite) {
  const directory = process.env.FACTORY_DIR
  const read = (name) => readFileSync(join(directory, name), 'utf8')
  const run = questionFor(event, canWrite)
  if (!run) return 'ignore'
  execFileSync('gh', ['run', 'download', run, '-n', 'plan-' + event.issue.number, '-D', directory])
  const authors = JSON.parse(read('authors.json'))
  writeFileSync(join(directory, 'question.txt'), run)
  if (!authors.every(canWrite) || !read('plan.md').startsWith('ASK\n')) return 'copy'
  writeFileSync(
    join(directory, 'issue.md'),
    read('issue.md') +
      '\nPrevious question\n' +
      read('plan.md') +
      '\nMaintainer answer\n' +
      event.comment.body,
  )
  writeFileSync(
    join(directory, 'authors.json'),
    JSON.stringify([...authors, event.comment.user.login]),
  )
  return 'start'
}
