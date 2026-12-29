import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

import {resume} from './answer.mjs'
import {community, gh, issueComments, judgedToday, snapshot} from './community.mjs'

const tenMinutes = 600000

export function authorize(event, canWrite, lastEdit) {
  if (
    event.action !== 'labeled' ||
    event.label.name !== 'factory' ||
    event.issue.state !== 'open' ||
    event.issue.pull_request ||
    !canWrite(event.sender.login)
  )
    return 'ignore'
  // The label approves a text the person has read, so a stranger must not swap it at the last moment.
  if (!canWrite(event.issue.user.login) && Date.now() - lastEdit() < tenMinutes) return 'changed'
  return 'start'
}

function lastEdit(number) {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split('/')
  const found = JSON.parse(
    gh([
      'api',
      'graphql',
      '-F',
      'number=' + number,
      '-f',
      'owner=' + owner,
      '-f',
      'name=' + name,
      '-f',
      'query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){lastEditedAt timelineItems(last:1,itemTypes:[RENAMED_TITLE_EVENT]){nodes{... on RenamedTitleEvent{createdAt}}}}}}',
    ]),
  ).data.repository.issue
  const times = [found.lastEditedAt, found.timelineItems.nodes[0]?.createdAt]
  return Math.max(0, ...times.filter(Boolean).map((time) => Date.parse(time)))
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
  const known = new Map()
  const canWrite = (login) => {
    if (!known.has(login)) {
      const permission = execFileSync(
        'gh',
        [
          'api',
          'repos/{owner}/{repo}/collaborators/' + encodeURIComponent(login) + '/permission',
          '--jq',
          '.permission',
        ],
        {encoding: 'utf8'},
      ).trim()
      known.set(login, ['write', 'maintain', 'admin'].includes(permission))
    }
    return known.get(login)
  }
  const {issue} = event
  let decision
  if (event.comment) decision = resume(event, canWrite)
  else if (event.action === 'labeled')
    decision = authorize(event, canWrite, () => lastEdit(issue.number))
  else {
    decision = community(event, {
      canWrite,
      comments: () => issueComments(issue.number),
      judged: () => judgedToday(event.sender, canWrite),
    })
  }
  const outside = decision !== 'ignore' && !canWrite(issue.user.login)
  writeFileSync(
    process.env.GITHUB_OUTPUT,
    'decision=' + decision + '\ncommunity=' + outside + '\n',
    {
      flag: 'a',
    },
  )
  if (['start', 'judge'].includes(decision) && !event.comment) {
    const save = (name, content) => writeFileSync(join(process.env.FACTORY_DIR, name), content)
    // Whoever approved the text decides later whether the daily limits for strangers apply.
    save('approved-by.txt', decision === 'judge' ? 'judge' : 'team')
    save('authors.json', JSON.stringify([issue.user.login]))
    save('issue.md', outside ? snapshot(issue) : issue.title + '\n\n' + (issue.body ?? ''))
  }
}
