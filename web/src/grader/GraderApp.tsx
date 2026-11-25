import { useState, type CSSProperties } from 'react'
import {
  KilterBoard,
  ROLE_INFO,
  framesToSelection,
  selectionToFrames,
  type Hold,
  type HoldRole,
} from '../components/KilterBoard'

/**
 * Barebones test page for the grade model: click holds, pick an angle, press Grade.
 * Talks to POST /api/grade (api/grade.py; proxied to 127.0.0.1:8000 by the Vite dev server).
 */

/** Role a hold takes on each click; after the last one it is cleared. */
const CYCLE: readonly HoldRole[] = ['middle', 'foot', 'start', 'finish']
const ANGLES = Array.from({ length: 15 }, (_, i) => i * 5)

interface GradeResult {
  grade: string
  v: number
  difficulty: number
  model: string
}

const box: CSSProperties = { background: '#fff', border: '1px solid #e4e4e7', borderRadius: 8, padding: 12 }

export default function GraderApp() {
  const [selection, setSelection] = useState<Record<number, HoldRole>>({})
  const [angle, setAngle] = useState(40)
  const [result, setResult] = useState<(GradeResult & { ms: number }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [paste, setPaste] = useState('')

  const frames = selectionToFrames(selection)
  const count = Object.keys(selection).length

  const onHoldClick = (hold: Hold, role: HoldRole | undefined) => {
    const next = role ? CYCLE[CYCLE.indexOf(role) + 1] : CYCLE[0]
    const s = { ...selection }
    if (next) s[hold.id] = next
    else delete s[hold.id]
    setSelection(s)
    setResult(null)
  }

  const grade = async () => {
    setBusy(true)
    setError(null)
    const t0 = performance.now()
    try {
      const res = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frames, angle }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setResult({ ...(body as GradeResult), ms: performance.now() - t0 })
    } catch (e) {
      setResult(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, justifyContent: 'center' }}>
      <div style={{ flex: '1 1 360px', maxWidth: 'min(560px, calc((100vh - 32px) * 1080 / 1504))' }}>
        <KilterBoard
          selection={selection}
          onHoldClick={onHoldClick}
          style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 8 }}
        />
      </div>

      <div style={{ flex: '0 1 320px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Grader prototype</h1>
        <p style={{ margin: 0, fontSize: 14, color: '#52525b' }}>
          Homewall 10x12 Full Ride. Click a hold to cycle{' '}
          {CYCLE.map((r, i) => (
            <span key={r}>
              <b style={{ color: ROLE_INFO[r].color, textShadow: '0 0 1px #000' }}>{ROLE_INFO[r].label}</b>
              {i < CYCLE.length - 1 ? ' → ' : ' → off.'}
            </span>
          ))}
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          Angle
          <select value={angle} onChange={(e) => { setAngle(Number(e.target.value)); setResult(null) }}>
            {ANGLES.map((a) => (
              <option key={a} value={a}>{a}°</option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={grade} disabled={busy || count === 0} style={{ flex: 1, padding: '8px 12px', fontSize: 16 }}>
            {busy ? 'Grading…' : `Grade (${count} holds)`}
          </button>
          <button type="button" onClick={() => { setSelection({}); setResult(null); setError(null) }} disabled={count === 0}>
            Clear
          </button>
        </div>

        <div style={box}>
          {result ? (
            <>
              <div style={{ fontSize: 40, fontWeight: 700 }}>V{result.v}</div>
              <div>{result.grade} · difficulty {result.difficulty.toFixed(2)}</div>
              <div style={{ fontSize: 12, color: '#71717a', marginTop: 4 }}>
                {result.model} · {result.ms.toFixed(0)} ms round trip
              </div>
            </>
          ) : error ? (
            <div style={{ color: '#b91c1c' }}>{error}</div>
          ) : (
            <div style={{ color: '#71717a' }}>No grade yet.</div>
          )}
        </div>

        <details>
          <summary style={{ cursor: 'pointer' }}>Frames</summary>
          <code style={{ display: 'block', wordBreak: 'break-all', fontSize: 12, margin: '8px 0' }}>{frames || '—'}</code>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              placeholder="Paste a frames string"
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="button" onClick={() => { setSelection(framesToSelection(paste)); setResult(null) }}>
              Load
            </button>
          </div>
        </details>
      </div>
    </main>
  )
}
