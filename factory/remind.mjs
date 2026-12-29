import {gh, issueComments, marks, state} from './community.mjs'
import {paused} from './texts.mjs'

const twoWeeks = 14 * 86400000

export function isForgotten(comments, now = Date.now()) {
  const latest = state(comments)
  return (
    latest?.kind === 'ask' &&
    now - Date.parse(latest.at) > twoWeeks &&
    !marks(comments).some((one) => one.kind === 'paused' && one.id > latest.id)
  )
}

if (import.meta.main) {
  const open = gh([
    'api',
    '--paginate',
    'repos/{owner}/{repo}/issues?state=open&labels=factory&per_page=100',
    '--jq',
    '.[]|select(.pull_request|not)|.number',
  ])
  for (const issue of open.split('\n').filter(Boolean)) {
    if (isForgotten(issueComments(issue))) {
      const body = paused + '\n\n<!-- factory-paused -->'
      gh(
        ['api', 'repos/{owner}/{repo}/issues/' + issue + '/comments', '--input', '-'],
        JSON.stringify({body}),
      )
    }
  }
}
