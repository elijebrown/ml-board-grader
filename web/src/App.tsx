import { useState } from 'react'
import {
  KilterBoard,
  HOLD_ROLES,
  ROLE_INFO,
  selectionToFrames,
  type Hold,
  type HoldRole,
} from './components/KilterBoard'
import './App.css'

function App() {
  const [selection, setSelection] = useState<Record<number, HoldRole>>({})
  const [activeRole, setActiveRole] = useState<HoldRole>('middle')
  const [lastClicked, setLastClicked] = useState<Hold | null>(null)
  const [hovered, setHovered] = useState<Hold | null>(null)

  const handleClick = (hold: Hold, role: HoldRole | undefined) => {
    setLastClicked(hold)
    setSelection((prev) => {
      const next = { ...prev }
      // Clicking a hold that already has the active role clears it.
      if (role === activeRole) delete next[hold.id]
      else next[hold.id] = activeRole
      return next
    })
  }

  return (
    <main className="demo">
      <div className="board">
        <KilterBoard selection={selection} onHoldClick={handleClick} onHoldHover={setHovered} />
      </div>

      <aside className="panel">
        <h1>Kilter Board</h1>
        <p className="sub">Homewall 10x12 · Full Ride LED Kit</p>

        <div className="roles">
          {HOLD_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              className={role === activeRole ? 'role active' : 'role'}
              style={{ borderColor: ROLE_INFO[role].color }}
              onClick={() => setActiveRole(role)}
            >
              <span className="dot" style={{ borderColor: ROLE_INFO[role].color }} />
              {ROLE_INFO[role].label}
            </button>
          ))}
        </div>

        <dl>
          <dt>Hovering</dt>
          <dd data-testid="hovered">{hovered ? `${hovered.key} (${hovered.setName})` : '—'}</dd>
          <dt>Last clicked</dt>
          <dd data-testid="clicked">
            {lastClicked ? `${lastClicked.key} · id ${lastClicked.id} · x ${lastClicked.x}, y ${lastClicked.y}` : '—'}
          </dd>
          <dt>Frames</dt>
          <dd data-testid="frames" className="frames">
            {selectionToFrames(selection) || '—'}
          </dd>
        </dl>

        <button type="button" className="clear" onClick={() => setSelection({})}>
          Clear
        </button>
      </aside>
    </main>
  )
}

export default App
