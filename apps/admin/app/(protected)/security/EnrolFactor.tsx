'use client'

import { useState } from 'react'
import { createClient } from '@natural-intelligence/db/client'

// Enrolment runs in the PROVIDER'S own flow. This component asks Supabase to
// create a factor, shows the secret for the administrator's own authenticator
// app, and passes the code they type back to Supabase to verify.
//
// It holds no secret of its own, stores nothing, and cannot raise a session's
// assurance level by itself — verify() does that, inside the provider, only on
// a correct code. An endpoint here that could grant aal2 without one would be
// the bypass the gate exists to close.

type Stage =
  | { at: 'idle' }
  | { at: 'enrolling' }
  | { at: 'confirm'; factorId: string; secret: string; uri: string }
  | { at: 'done'; label: string }
  | { at: 'failed'; message: string }

export function EnrolFactor({ existingNames }: { existingNames: string[] }) {
  const [stage, setStage] = useState<Stage>({ at: 'idle' })
  const [code, setCode] = useState('')
  const [name, setName] = useState('')

  async function begin() {
    setStage({ at: 'enrolling' })
    const supabase = createClient()
    const friendlyName = name.trim() || `device-${existingNames.length + 1}`

    if (existingNames.includes(friendlyName)) {
      setStage({ at: 'failed', message: `A factor named "${friendlyName}" already exists. Choose another name.` })
      return
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName,
    })
    if (error || !data) {
      setStage({ at: 'failed', message: error?.message ?? 'Enrolment was refused and gave no reason.' })
      return
    }
    setStage({ at: 'confirm', factorId: data.id, secret: data.totp.secret, uri: data.totp.uri })
  }

  async function confirm() {
    if (stage.at !== 'confirm') return
    const supabase = createClient()

    const challenge = await supabase.auth.mfa.challenge({ factorId: stage.factorId })
    if (challenge.error || !challenge.data) {
      setStage({ at: 'failed', message: challenge.error?.message ?? 'Could not start a challenge.' })
      return
    }

    const verified = await supabase.auth.mfa.verify({
      factorId: stage.factorId,
      challengeId: challenge.data.id,
      code: code.trim(),
    })
    if (verified.error) {
      // The factor stays unverified. It does not count towards recovery, which
      // is why a wrong code cannot quietly satisfy the gate.
      setStage({ at: 'failed', message: `${verified.error.message} The factor was not verified.` })
      return
    }

    setStage({ at: 'done', label: name.trim() || 'this device' })
    setCode('')
    setName('')
  }

  if (stage.at === 'done') {
    return (
      <div className="rounded-md border border-green-500 bg-green-50 p-4 text-sm text-green-950">
        <p className="font-semibold">Factor verified on {stage.label}.</p>
        <p className="mt-1">Reload this page to see the updated count. Two verified factors are needed
          before enforcement will arm.</p>
      </div>
    )
  }

  return (
    <div className="rounded-md border border-ink-faint p-4">
      {stage.at === 'confirm' ? (
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-ink-strong">Add this secret to your authenticator app</p>
          <code className="block break-all rounded bg-surface-sunken px-3 py-2 font-mono text-xs">
            {stage.secret}
          </code>
          <p className="text-ink-muted">
            Or use the setup URI: <code className="break-all text-xs">{stage.uri}</code>
          </p>
          <label className="block">
            <span className="text-ink-muted">Six-digit code from the app</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              className="mt-1 block w-40 rounded border border-ink-faint px-3 py-2 font-mono"
            />
          </label>
          <button
            type="button"
            onClick={confirm}
            disabled={code.trim().length < 6}
            className="rounded bg-ink-strong px-4 py-2 text-surface-base disabled:opacity-40"
          >
            Verify this factor
          </button>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <label className="block">
            <span className="text-ink-muted">Name for this device (so you can tell them apart)</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="phone, or laptop"
              className="mt-1 block w-64 rounded border border-ink-faint px-3 py-2"
            />
          </label>
          <button
            type="button"
            onClick={begin}
            disabled={stage.at === 'enrolling'}
            className="rounded bg-ink-strong px-4 py-2 text-surface-base disabled:opacity-40"
          >
            {stage.at === 'enrolling' ? 'Starting…' : 'Add an authentication factor'}
          </button>
          {stage.at === 'failed' && (
            <p className="rounded border border-red-500 bg-red-50 px-3 py-2 text-red-950">{stage.message}</p>
          )}
        </div>
      )}
    </div>
  )
}
