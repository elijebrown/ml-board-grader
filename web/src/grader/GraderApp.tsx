import { useState, type CSSProperties } from 'react'
import {
  KilterBoard,
  ROLE_INFO,
  framesToSelection,
  selectionToFrames,
  type Hold,
  type HoldRole,
} from '../components/KilterBoard'
import popularClimbs from './popularClimbs.json'

/**
 * Barebones test page for the grade model: click holds, pick an angle, press Grade.
 * The list holds the 15 most-ascended Homewall climbs at 40° in kilter.db, with
 * their logged grades, to compare against the model.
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
  /** Std of the 5 fold predictions; `unusual` when above the 99th percentile on real climbs. */
  spread: number
  unusual: boolean
  /** Only with a model trained with the grade-probability head. */
  confidence: { within_1v: number; within_3: number } | null
}

const box: CSSProperties = { background: '#fff', border: '1px solid #e4e4e7', borderRadius: 8, padding: 12 }

export default function GraderApp() {
  const [selection, setSelection] = useState<Record<number, HoldRole>>({})
  const [angle, setAngle] = useState(40)
  const [result, setResult] = useState<(GradeResult & { ms: number }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [paste, setPaste] = useState('')
  const [picked, setPicked] = useState<number | null>(null)

  const frames = selectionToFrames(selection)
  const count = Object.keys(selection).length

  const onHoldClick = (hold: Hold, role: HoldRole | undefined) => {
    const next = role ? CYCLE[CYCLE.indexOf(role) + 1] : CYCLE[0]
    const s = { ...selection }
    if (next) s[hold.id] = next
    else delete s[hold.id]
    setSelection(s)
    setResult(null)
    setPicked(null)
  }

  const pick = (i: number) => {
    const c = popularClimbs[i]
    setSelection(framesToSelection(c.frames))
    setAngle(c.angle)
    setResult(null)
    setError(null)
    setPicked(i)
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
          <select value={angle} onChange={(e) => { setAngle(Number(e.target.value)); setResult(null); setPicked(null) }}>
            {ANGLES.map((a) => (
              <option key={a} value={a}>{a}°</option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={grade} disabled={busy || count === 0} style={{ flex: 1, padding: '8px 12px', fontSize: 16 }}>
            {busy ? 'Grading…' : `Grade (${count} holds)`}
          </button>
          <button type="button" onClick={() => { setSelection({}); setResult(null); setError(null); setPicked(null) }} disabled={count === 0}>
            Clear
          </button>
        </div>

        <div style={box}>
          {result ? (
            <>
              <div style={{ fontSize: 40, fontWeight: 700 }}>V{result.v}</div>
              <div>{result.grade} · difficulty {result.difficulty.toFixed(2)}</div>
              {result.unusual && (
                <div style={{ color: '#b91c1c', marginTop: 4 }}>
                  Unusual climb: the models disagree (spread {result.spread.toFixed(2)}), don't trust this grade.
                </div>
              )}
              {result.confidence && (
                <div style={{ marginTop: 4 }}>
                  {Math.round(result.confidence.within_1v * 100)}% within ±1 V ·{' '}
                  {Math.round(result.confidence.within_3 * 100)}% within ±3 sub-grades
                </div>
              )}
              {picked !== null && (
                <div style={{ marginTop: 4 }}>
                  Logged: <b>{popularClimbs[picked].grade}</b> · difficulty {popularClimbs[picked].difficulty.toFixed(2)}
                </div>
              )}
              <div style={{ fontSize: 12, color: '#71717a', marginTop: 4 }}>
                {result.model} · spread {result.spread.toFixed(2)} · {result.ms.toFixed(0)} ms round trip
              </div>
            </>
          ) : error ? (
            <div style={{ color: '#b91c1c' }}>{error}</div>
          ) : (
            <div style={{ color: '#71717a' }}>No grade yet.</div>
          )}
        </div>

        <div style={{ ...box, padding: 0 }}>
          <div style={{ padding: '8px 12px', fontWeight: 600, borderBottom: '1px solid #e4e4e7' }}>Most repeated climbs</div>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 360, overflowY: 'auto' }}>
            {popularClimbs.map((c, i) => (
              <li key={c.frames}>
                <button
                  type="button"
                  onClick={() => pick(i)}
                  aria-pressed={picked === i}
                  style={{
                    display: 'flex', width: '100%', gap: 8, alignItems: 'baseline', padding: '6px 12px',
                    border: 0, borderBottom: '1px solid #f4f4f5', cursor: 'pointer', textAlign: 'left', font: 'inherit',
                    background: picked === i ? '#e0f2fe' : 'transparent',
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name}
                  </span>
                  <b>{c.grade.split('/')[1]}</b>
                  <span style={{ fontSize: 12, color: '#71717a', whiteSpace: 'nowrap' }}>
                    {c.angle}° · {c.ascents.toLocaleString()} sends
                  </span>
                </button>
              </li>
            ))}
          </ol>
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
            <button type="button" onClick={() => { setSelection(framesToSelection(paste)); setResult(null); setPicked(null) }}>
              Load
            </button>
          </div>
        </details>
      </div>
    </main>
  )
}
