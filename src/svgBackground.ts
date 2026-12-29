import {useEffect, useRef, useState} from 'react'
import type {SanityClient as Client} from 'sanity'

export const backgrounds = ['Studio', 'Light', 'Dark'] as const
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
  }>({client, value, readOnly, background: 'Studio'})
  const revision = useRef(0)

  if (state.value !== value || state.client !== client || state.readOnly !== readOnly) {
    setState({client, value, readOnly, background: 'Studio'})
  }
  useEffect(() => {
    if (!client || !value) return undefined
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
  }, [client, value, readOnly])

  function setBackground(background: Background) {
    if (background === state.background && !state.failed) return
    revision.current += 1
    const selection = {client, value, readOnly, background}
    setState(selection)
    if (!client || !value || readOnly) return
    // Serialize rapid choices so a slow write cannot undo a later reset.
    const save = async () => {
      const id = await identifier(value)
      if (background === 'Studio') await client.delete(id)
      else
        await client.createOrReplace({
          _id: id,
          _type: 'inlineSvgBackground',
          background,
        })
    }
    const pending = (writes.get(value) ?? Promise.resolve()).then(save).catch(() => {
      setState((previous) => (previous === selection ? {...selection, failed: true} : previous))
    })
    writes.set(value, pending)
    void pending.finally(() => {
      if (writes.get(value) === pending) writes.delete(value)
    })
  }
  return {background: state.background, setBackground, failed: state.failed}
}
