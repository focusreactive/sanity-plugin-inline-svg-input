import {useEffect, useRef, useState} from 'react'
import type {SanityClient as Client} from 'sanity'

export const backgrounds = ['Auto', 'Light', 'Dark'] as const
type Background = (typeof backgrounds)[number]

async function identifier(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return (
    'inlineSvgBackground.' +
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}

// A field can reopen before its previous save finishes.
const writes = new Map<string, Promise<void>>()

export function useSvgBackground(
  client: Client | undefined,
  value: string | undefined,
  readOnly = false,
) {
  const [state, setState] = useState<{
    client?: Client
    value?: string
    readOnly: boolean
    background: Background
    failed?: boolean
    editedValue?: string
    /** The edited value can have a saved background of its own, which then wins. */
    reload?: boolean
    localChoice?: boolean
  }>({client, value, readOnly, background: 'Auto'})
  const revision = useRef(0)

  if (state.value !== value || state.client !== client || state.readOnly !== readOnly) {
    const inherited = value && state.editedValue === value && client === state.client && !readOnly
    setState({
      client,
      value,
      readOnly,
      background: inherited ? state.background : 'Auto',
      localChoice: Boolean(inherited) && !state.reload,
      failed: inherited ? state.failed : false,
    })
  }
  useEffect(() => {
    if (!client || !value || state.localChoice) return undefined
    let active = true
    const current = revision.current
    const load = async () => {
      try {
        const id = await identifier(value)
        await writes.get(value)
        if (!active || current !== revision.current) return
        const document = await client.getDocument<{background?: unknown}>(id)
        const choice = document?.background
        if (active && current === revision.current && (choice === 'Dark' || choice === 'Light')) {
          setState({client, value, readOnly, background: choice})
        }
      } catch {
        // A missing permission or offline Studio must never block the preview.
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [client, value, readOnly, state.localChoice])

  function setBackground(background: Background) {
    if (background === state.background && !state.failed) return
    revision.current += 1
    const selection = {client, value, readOnly, background, localChoice: true}
    setState(selection)
    persist(value, background)
  }

  function carryBackground(editedValue: string) {
    if (editedValue === value || state.background === 'Auto' || readOnly) return
    setState({...state, editedValue, failed: false})
    persist(editedValue, state.background)
  }

  /** The original has its own saved background. One that could not be saved exists only here. */
  function returnBackground(original: string) {
    if (state.failed && state.background !== 'Auto')
      setState({...state, editedValue: original, reload: true})
  }

  function persist(target: string | undefined, background: Background) {
    if (!client || !target || readOnly) return
    // Serialize rapid choices so a slow write cannot undo a later reset.
    const save = async () => {
      const id = await identifier(target)
      if (background === 'Auto') await client.delete(id)
      else
        await client.createOrReplace({
          _id: id,
          _type: 'inlineSvgBackground',
          background,
        })
    }
    const pending = (writes.get(target) ?? Promise.resolve()).then(save).catch(() => {
      setState((previous) =>
        (previous.value === target || previous.editedValue === target) &&
        previous.background === background
          ? {...previous, failed: true}
          : previous,
      )
    })
    writes.set(target, pending)
    void pending.finally(() => {
      if (writes.get(target) === pending) writes.delete(target)
    })
  }
  return {
    background: state.background,
    setBackground,
    carryBackground,
    returnBackground,
    failed: state.failed,
  }
}
