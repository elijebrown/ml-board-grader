import { useEffect, useRef, useState } from "react";
import cowDance from "./assets/cow-dance.webp";
import jamasDog from "./assets/jamas-dog.webp";
import { AngleSelector } from "./components/AngleSelector";
import {
  KilterBoard,
  ROLE_INFO,
  selectionToFrames,
  type Hold,
  type HoldRole,
} from "./components/KilterBoard";

type CycleMode = "default" | "start" | "end" | "kickboard";

/**
 * Roles a hold steps through on repeated clicks, by the mode it was first
 * selected in. After the last role the hold is cleared.
 */
const ROLE_CYCLES: Record<CycleMode, readonly HoldRole[]> = {
  default: ["middle", "foot", "start", "finish"],
  start: ["start", "middle", "foot", "finish"],
  end: ["finish", "middle", "foot", "start"],
  kickboard: ["foot"],
};

/** Holds at or above this height (Kilter units) are the top three rows. */
const END_ZONE_MIN_Y = 132;
/** Holds at or below this height are the kickboard (bottom two rows). */
const KICKBOARD_MAX_Y = -4;

/** Cycle mode for a hold that is not selected yet. */
function initialMode(
  hold: Hold,
  selection: Readonly<Record<number, HoldRole>>,
): CycleMode {
  // Kickboard holds are only ever feet.
  if (hold.y <= KICKBOARD_MAX_Y) return "kickboard";
  const roles = Object.values(selection);
  // A climb tops out on at most two end holds.
  const endCount = roles.filter((role) => role === "finish").length;
  if (hold.y >= END_ZONE_MIN_Y && endCount < 2) return "end";
  // A climb opens with up to two start holds.
  if (roles.length <= 1) return "start";
  return "default";
}

/** Most holds a climb can have; further clicks on new holds are ignored. */
const MAX_HOLDS = 20;

/** Pictures shown over the board after a submit, and for how long. */
const EFFECTS = { cow: cowDance, dog: jamasDog } as const;
type Effect = keyof typeof EFFECTS;
const EFFECT_MS = 1500;

/** What POST /api/grade (api/grade.py) answers. */
type Oracle =
  | { status: "loading" }
  | { status: "done"; grade: string; v: number; difficulty: number }
  | { status: "error"; message: string };

async function fetchGrade(frames: string, angle: number) {
  const res = await fetch("/api/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frames, angle }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as { grade: string; v: number; difficulty: number };
}

/** A climb needs at least one start hold and one end hold. */
function isValidClimb(selection: Readonly<Record<number, HoldRole>>): boolean {
  const roles = Object.values(selection);
  return roles.includes("start") && roles.includes("finish");
}

/** Legend entries, in the order a climb reads. */
const LEGEND: readonly { role: HoldRole; label: string }[] = [
  { role: "start", label: "Start" },
  { role: "middle", label: "Middle" },
  { role: "foot", label: "Feet" },
  { role: "finish", label: "End" },
];

function App() {
  const [selection, setSelection] = useState<Record<number, HoldRole>>({});
  /** Cycle each selected hold is stepping through, by placement id. */
  const [modes, setModes] = useState<Record<number, CycleMode>>({});
  const [angle, setAngle] = useState(40);
  const hasSelection = Object.keys(selection).length > 0;
  const [effect, setEffect] = useState<Effect | null>(null);
  const effectTimer = useRef<number | undefined>(undefined);
  const [oracle, setOracle] = useState<Oracle | null>(null);

  useEffect(() => () => window.clearTimeout(effectTimer.current), []);

  const onSubmit = () => {
    window.clearTimeout(effectTimer.current);
    const valid = isValidClimb(selection);
    setEffect(valid ? "cow" : "dog");
    effectTimer.current = window.setTimeout(() => setEffect(null), EFFECT_MS);
    if (!valid) {
      setOracle(null);
      return;
    }
    setOracle({ status: "loading" });
    fetchGrade(selectionToFrames(selection), angle)
      .then((r) => setOracle({ status: "done", ...r }))
      .catch((e: unknown) =>
        setOracle({
          status: "error",
          message: e instanceof Error ? e.message : String(e),
        }),
      );
  };

  const handleClick = (hold: Hold) => {
    if (effect) return;
    const current = selection[hold.id];
    if (!current && Object.keys(selection).length >= MAX_HOLDS) return;
    const mode = current ? modes[hold.id] : initialMode(hold, selection);
    const cycle = ROLE_CYCLES[mode];
    // Unselected holds take the first role; selected ones take the next.
    const role = current ? cycle[cycle.indexOf(current) + 1] : cycle[0];

    const nextSelection = { ...selection };
    const nextModes = { ...modes };
    if (role) {
      nextSelection[hold.id] = role;
      nextModes[hold.id] = mode;
    } else {
      delete nextSelection[hold.id];
      delete nextModes[hold.id];
    }
    setSelection(nextSelection);
    setModes(nextModes);
  };

  const clearAll = () => {
    setSelection({});
    setModes({});
  };

  return (
    <main className="flex flex-wrap items-start justify-center gap-3 px-3 py-6 text-centre">
      <div className="flex-col flex gap-2">
        <h1 className="m-0 font-display text-2xl font-bold text-ink-strong">
          Board Oracle
        </h1>
        <ul className="m-0 flex list-none items-center justify-center gap-3 p-0 pt-4">
          {LEGEND.map(({ role, label }) => (
            <li key={role} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-3 rounded-full border-3"
                style={{ borderColor: ROLE_INFO[role].color }}
              />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <div className="max-w-[min(640px,calc((100vh-48px)*1080/1504))] flex-[1_1_420px]">
        <div className="relative overflow-hidden rounded-lg border-5 border-board">
          <KilterBoard selection={selection} onHoldClick={handleClick} />
          {/* Tint sits inside the border; always mounted so it can fade. */}
          <div
            aria-hidden="true"
            className={`absolute inset-0 bg-black transition-opacity duration-200 ${
              effect ? "opacity-35" : "pointer-events-none opacity-0"
            }`}
          />
          {effect && (
            <img
              src={EFFECTS[effect]}
              alt=""
              className="pointer-events-none absolute top-1/2 left-1/2 w-1/2 -translate-x-1/2 -translate-y-1/2"
            />
          )}
        </div>
        <AngleSelector value={angle} onChange={setAngle} className="mt-3" />
        <div className="flex space-between items-center">
          <button
            type="button"
            aria-label="Clear all holds"
            title="Clear all holds"
            disabled={!hasSelection}
            className={`ml-auto flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-current text-ink-strong transition-opacity duration-300 hover:bg-ink-strong/10 ${
              hasSelection
                ? "cursor-pointer opacity-100"
                : "pointer-events-none opacity-0"
            }`}
            onClick={clearAll}
          >
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="size-3.5 fill-none stroke-current stroke-2 [stroke-linecap:round]"
            >
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="mx-auto mt-2 block cursor-pointer rounded-lg bg-board px-6 py-2.5 font-display text-base font-bold text-white shadow-[0_4px_0_#2f5f88] transition-[transform,box-shadow,filter] duration-100 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-strong active:translate-y-1 active:shadow-[0_0_0_#2f5f88]"
          >
            Consult Oracle
          </button>
        </div>
        {oracle && (
          <p
            className="mt-2 text-center font-display text-2xl font-bold text-ink-strong"
            aria-live="polite"
          >
            {oracle.status === "loading" && "…"}
            {oracle.status === "done" && `V${oracle.v} · ${oracle.grade}`}
            {oracle.status === "error" && (
              <span className="text-base font-normal text-red-700">
                {oracle.message}
              </span>
            )}
          </p>
        )}
        <p className="mt-1 opacity-70">Homewall 10x12 · Full Ride</p>
      </div>
    </main>
  );
}

export default App;
