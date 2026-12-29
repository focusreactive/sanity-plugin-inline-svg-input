import assert from 'node:assert/strict'
import test from 'node:test'

import {limits} from './community.mjs'
import {edited, newIssue, opened, world} from './simulator.mjs'
import * as texts from './texts.mjs'

test('daily limits hold for one person and for everybody', (context) => {
  const one = world(context)
  const decisions = [1, 2, 3, 4, 5].map((number) => one.happen(opened(newIssue({number}))).decision)
  assert.deepEqual(decisions, ['judge', 'judge', 'judge', 'limit', 'ignore'])
  assert.ok(one.bodies(4)[0].startsWith(texts.wait.limit))

  const crowd = world(context)
  const from = (id, number) =>
    opened(newIssue({number, user: {id, login: 'person-' + id, type: 'User'}}))
  const starts = []
  const seen = []
  for (let id = 100; id < 101 + limits.judged.everybody; id += 1) {
    const {decision, start} = crowd.happen(from(id, id), {judge: 'GO bug', plan: 'PLAN\nok'})
    seen.push(decision)
    starts.push(start)
  }
  assert.equal(seen.at(-1), 'limit')
  assert.equal(starts.filter(Boolean).length, limits.go.everybody)
  const plans = crowd.store().comments.filter((item) => /factory-plan:\d+ -->$/.test(item.body))
  assert.equal(plans.length, limits.plan.everybody)
})

test('one person uses up only their own share, and a deleted account stops nobody', (context) => {
  const {happen, change, store} = world(context)
  const actor = {id: 77, login: 'deleted', type: 'User'}
  const title = 'Factory issue 9 edited'
  const runs = Array.from({length: 900}, () => ({run_number: 0, display_title: title, actor}))
  change({runs})
  assert.equal(happen(opened(newIssue())).decision, 'judge')
  assert.equal(happen(edited(newIssue({number: 9, user: actor}))).decision, 'ignore')
  assert.equal(store().comments.length, 1)
  change({runs: [...runs, ...runs]})
  assert.equal(happen(opened(newIssue({number: 6}))).decision, 'limit')
})

test('two runs that take the last place at once leave only one start', (context) => {
  const {happen, change, bodies, store} = world(context)
  const rival = {id: 999, issue: 8, body: 'x\n\n<!-- factory-go:50 -->'}
  change({race: [rival]})
  assert.equal(happen(opened(newIssue()), {judge: 'GO bug', plan: 'PLAN\nok'}).start, false)
  assert.ok(bodies()[0].startsWith(texts.wait.limit))
  assert.deepEqual(store().labels[5], ['needs-triage'])
})
