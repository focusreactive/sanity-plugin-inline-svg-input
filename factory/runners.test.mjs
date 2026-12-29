import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {test} from 'node:test'

import {parse} from 'yaml'

const directory = new URL('../.github/workflows/', import.meta.url)

for (const filename of readdirSync(directory).filter((name) => /\.ya?ml$/i.test(name))) {
  test(`${filename} runs every job on Blacksmith`, () => {
    const workflow = parse(readFileSync(new URL(filename, directory), 'utf8'))
    for (const [name, job] of Object.entries(workflow.jobs)) {
      // Local reusable workflows declare their runners in the called file.
      if (job.uses?.startsWith('./.github/workflows/')) continue
      assert.ok(
        ['blacksmith-2vcpu-ubuntu-2404', 'blacksmith-4vcpu-ubuntu-2404'].includes(job['runs-on']),
        `${filename} job ${name} must use a Blacksmith runner`,
      )
    }
  })
}
