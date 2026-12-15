import {readFileSync} from 'node:fs'
import {join} from 'node:path'

/** Reads an SVG from `test/fixtures` as text. Vitest runs from the repo root. */
export function fixture(name: string): string {
  return readFileSync(join(process.cwd(), 'test/fixtures', name), 'utf8')
}
