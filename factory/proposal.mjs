const folders = ['src', 'test', 'e2e']
export const studio = 'dev/studio/sanity.config.ts'
export const readme = 'README.md'
export const examples = [studio, readme]
export const paths = [...folders, ...examples]
export const permissions = paths.map(
  (name) => 'Edit(./' + name + (folders.includes(name) ? '/**' : '') + ')',
)

export function allowedPath(name) {
  return (
    examples.includes(name) ||
    (folders.includes(name.split('/')[0]) && /^[\w-]+\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(name))
  )
}

const field =
  /^    defineField\(\{\n      name: '([a-z][a-zA-Z0-9]{0,40})Example',\n      title: '([A-Za-z][A-Za-z0-9 -]{2,60})',\n      type: 'inlineSvg',\n      options: \{\1: (true|false|\d{1,6}|'[a-zA-Z]{1,24}')\},\n    \}\),\n/
const paragraph =
  /^`([a-z][a-zA-Z0-9]{0,40})` ([A-Za-z][A-Za-z0-9 ,'-]{8,180})\. Default is ([A-Za-z0-9][A-Za-z0-9 -]{0,40})\. Example: `options: \{\1: (true|false|\d{1,6}|'[a-zA-Z]{1,24}')\}`\.\n\n/

// A previously generated example can be updated. Compare everything outside the
// contiguous example block byte for byte, including the surrounding TypeScript.
function splitExamples(content, config, label) {
  const anchor = config ? "    defineField({\n      name: 'icons'," : '## Preview\n'
  const offset = content.indexOf(anchor)
  if (offset < 0) throw new Error('Missing ' + label + ' anchor')
  const lines = content.slice(0, offset).split('\n')
  const count = config ? 6 : 2
  const entries = new Map()
  while (lines.length > count) {
    const block = lines.slice(-count - 1).join('\n')
    const match = (config ? field : paragraph).exec(block)
    if (!match) break
    const key = match[1]
    if (key in Object.prototype || entries.has(key) || !match[2].trim().includes(' '))
      throw new Error('Invalid ' + label + ' example')
    entries.set(key, {block, value: match.at(-1)})
    lines.splice(-count - 1, count)
  }
  return {prefix: lines.join('\n'), suffix: content.slice(offset), entries}
}

export function validateExample(name, before, after) {
  const config = name === studio
  const label = config ? 'Studio field' : 'README'
  const original = splitExamples(before, config, label)
  const updated = splitExamples(after, config, label)
  if (
    original.prefix !== updated.prefix ||
    original.suffix !== updated.suffix ||
    [...original.entries.keys()].some((key) => !updated.entries.has(key))
  )
    throw new Error('Invalid ' + label + ' edit')
  const values = new Map()
  for (const [key, {block, value}] of updated.entries) {
    if (config && updated.prefix.includes("name: '" + key + "Example'"))
      throw new Error('Duplicate Studio field')
    if (original.entries.get(key)?.block !== block) values.set(key, value)
  }
  if (!values.size) throw new Error('Missing ' + label + ' change')
  return values
}

export function proposal(build) {
  const [first, second, ...body] = build.split('\n')
  const title = first.match(/^Title: (.*)$/)?.[1] ?? ''
  const declaration = first.startsWith('Options: ') ? first : second
  const options = declaration?.match(/^Options: ([a-z][a-zA-Z0-9]*(?:, [a-z][a-zA-Z0-9]*)*)$/)?.[1]
  const subject = title.split(': ')[1] ?? ''
  const problems = []
  if (
    title.length > 72 ||
    !/^(feat|fix|perf|refactor|docs|test|build|ci|chore|style)\([a-z][a-z-]*\): [a-z]+(?: [a-z]+(?:-[a-z]+)*){2,}$/.test(
      title,
    ) ||
    /\b(issues?|bugs?|work|changes?|propose|better|improve|update|stuff|requested|request|something|enhance|things|placeholder|todo|wip|misc|various)\b/.test(
      title,
    ) ||
    !/\b(svg|svgs|icons?|preview|upload|input|field|studio|drawing|images?|editor|files?|colors?|logo|toolbar|animation|playback|canvas|markup|sanitizer|gradient|background|size|sizes|code|keyboard|focus|contrast|buttons?)\b/.test(
      subject,
    )
  )
    problems.push('Missing or weak title')
  if (!options || (options !== 'none' && options.split(', ').includes('none')))
    problems.push('Missing option declaration')
  return {
    title,
    keys: options && options !== 'none' ? options.split(', ') : [],
    body: body.join('\n').trim(),
    problems,
  }
}

export function reviewExamples(build, changes) {
  const {problems, keys} = proposal(build)
  const fields = changes.get(studio) ?? new Map()
  const paragraphs = changes.get(readme) ?? new Map()
  for (const key of new Set([...keys, ...fields.keys(), ...paragraphs.keys()])) {
    if (!fields.has(key)) problems.push('Missing Studio field')
    if (!paragraphs.has(key)) problems.push('Missing README example')
    if (
      !keys.includes(key) ||
      (fields.has(key) && paragraphs.has(key) && fields.get(key) !== paragraphs.get(key))
    )
      problems.push('Option examples disagree')
  }
  return problems
}
