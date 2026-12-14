import type {FormPatch, PatchEvent} from 'sanity'

/**
 * Applies the root-level `set` and `unset` patches the input emits to a stored string, the
 * way the Studio form would for a string field.
 */
export function applyPatches(
  current: string | undefined,
  patchOrEvent: PatchEvent | FormPatch | FormPatch[],
): string | undefined {
  const patches =
    'patches' in patchOrEvent
      ? patchOrEvent.patches
      : Array.isArray(patchOrEvent)
        ? patchOrEvent
        : [patchOrEvent]
  let value = current
  for (const patch of patches) {
    if (patch.path.length > 0)
      throw new Error(`Unexpected nested patch path ${JSON.stringify(patch.path)}`)
    if (patch.type === 'set') {
      if (typeof patch.value !== 'string') throw new Error('Expected a string value')
      value = patch.value
    } else if (patch.type === 'unset') value = undefined
    else throw new Error(`Unexpected patch type ${patch.type}`)
  }
  return value
}
