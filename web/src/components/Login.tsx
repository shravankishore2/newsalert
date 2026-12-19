import { useState, type FormEvent } from 'react'
import { api } from '../api'

export default function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const r = await api.login(pw)
    setBusy(false)
    if (r.ok) onDone()
    else setError(r.error)
  }

  return (
    <main className="gate">
      <form onSubmit={submit}>
        <h1 className="brand"><img src="/favicon.svg" alt="" width="28" height="28" />QuantRadar</h1>
        <p>The news licences cover personal use only, so this dashboard is private.</p>
        <label htmlFor="pw">Password</label>
        <div className="gate-row">
          <input id="pw" className="ctl" type="password" autoComplete="current-password" autoFocus aria-invalid={!!error}
            aria-describedby={error ? 'pw-err' : undefined} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn primary" disabled={busy || !pw}>{busy ? 'Checking…' : 'Log in'}</button>
        </div>
        {error && <p id="pw-err" className="gate-error" role="alert">{error}</p>}
      </form>
    </main>
  )
}
