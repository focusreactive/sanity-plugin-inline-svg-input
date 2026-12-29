import assert from 'node:assert/strict'
import test from 'node:test'

import {limits} from './community.mjs'
import {newIssue, opened, world} from './simulator.mjs'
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

  const flood = world(context)
  flood.change({total: 5000})
  assert.equal(flood.happen(opened(newIssue())).decision, 'ignore')
})

test('two runs that take the last place at once leave only one start', (context) => {
  const {happen, change, bodies, store} = world(context)
  const rival = {id: 999, issue: 8, body: 'x\n\n<!-- factory-go:50 -->'}
  change({race: [rival]})
  assert.equal(happen(opened(newIssue()), {judge: 'GO bug', plan: 'PLAN\nok'}).start, false)
  assert.ok(bodies()[0].startsWith(texts.wait.limit))
  assert.deepEqual(store().labels[5], ['needs-triage'])
})
