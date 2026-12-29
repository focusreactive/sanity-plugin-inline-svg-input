import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

import {resume} from './answer.mjs'
import {community, fingerprint, gh, issueComments, judgedToday, snapshot} from './community.mjs'

const tenMinutes = 600000

export function authorize(event, canWrite, times) {
  if (
    event.action !== 'labeled' ||
    event.label.name !== 'factory' ||
    event.issue.state !== 'open' ||
    event.issue.pull_request ||
    !canWrite(event.sender.login)
  )
    return 'ignore'
  // The label approves a text the person has read, so a stranger must not swap it at the last
  // moment. Later edits count too, because GitHub only tells when the last one happened.
  if (!canWrite(event.issue.user.login)) {
    const {edited, approved} = times()
    if (!approved || edited > approved - tenMinutes) return 'changed'
  }
  return 'start'
}

function readTimes({issue, sender}) {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split('/')
  const found = JSON.parse(
    gh([
      'api',
      'graphql',
      '-F',
      'number=' + issue.number,
      '-f',
      'owner=' + owner,
      '-f',
      'name=' + name,
      '-f',
      'query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){lastEditedAt renamed:timelineItems(last:1,itemTypes:[RENAMED_TITLE_EVENT]){nodes{... on RenamedTitleEvent{createdAt}}} labeled:timelineItems(last:50,itemTypes:[LABELED_EVENT]){nodes{... on LabeledEvent{createdAt label{name} actor{login}}}}}}}',
    ]),
  ).data.repository.issue
  const label = found.labeled.nodes.findLast(
    // The factory sets this label too, and that is no approval.
    (one) => one.label.name === 'factory' && one.actor?.login === sender.login,
  )
  const edits = [found.lastEditedAt, found.renamed.nodes[0]?.createdAt].filter(Boolean)
  return {
    edited: Math.max(0, ...edits.map((time) => Date.parse(time))),
    approved: label && Date.parse(label.createdAt),
  }
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
  const known = new Map()
  const canWrite = (login) => {
    if (!known.has(login)) {
      const {status, stdout, stderr} = spawnSync(
        'gh',
        [
          'api',
          'repos/{owner}/{repo}/collaborators/' + encodeURIComponent(login) + '/permission',
          '--jq',
          '.permission',
        ],
        {encoding: 'utf8'},
      )
      // A deleted or renamed account has no access. Any other failure stops the run.
      if (status !== 0 && !/\(HTTP 404\)/.test(stderr)) throw new Error('No answer about access')
      known.set(login, status === 0 && ['write', 'maintain', 'admin'].includes(stdout.trim()))
    }
    return known.get(login)
  }
  const {issue} = event
  let decision
  if (event.comment) decision = resume(event, canWrite)
  else if (event.action === 'labeled') decision = authorize(event, canWrite, () => readTimes(event))
  else {
    decision = community(event, {
      canWrite,
      comments: () => issueComments(issue.number),
      judged: () => judgedToday(event.sender, canWrite),
    })
  }
  const outside = decision !== 'ignore' && !canWrite(issue.user.login)
  const isNew = ['start', 'judge'].includes(decision) && !event.comment
  const text = isNew && outside ? snapshot(issue) : issue.title + '\n\n' + (issue.body ?? '')
  // An edit that is not in this event has an event of its own, which goes to the judge.
  if (text === undefined) decision = decision === 'judge' ? 'ignore' : 'changed'
  writeFileSync(
    process.env.GITHUB_OUTPUT,
    'decision=' + decision + '\ncommunity=' + outside + '\n',
    {
      flag: 'a',
    },
  )
  if (isNew && text !== undefined) {
    const save = (name, content) => writeFileSync(join(process.env.FACTORY_DIR, name), content)
    // Whoever approved the text decides later whether the daily limits for strangers apply.
    save('approved-by.txt', decision === 'judge' ? 'judge' : 'team')
    save('community.txt', String(outside))
    save('fingerprint.txt', fingerprint(issue))
    // Everybody but a stranger who wrote part of the text. They must still have access later.
    save('authors.json', JSON.stringify(outside ? [] : [issue.user.login]))
    save('issue.md', text)
  }
}
