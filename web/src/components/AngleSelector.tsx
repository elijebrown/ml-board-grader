import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

const VIEW_W = 380;
const VIEW_H = 64;
/** Opacity of every value except the one at the front. */
const DIMMED = 0.3;
/** Radius of the wheel the values ride on, in viewBox units. */
const R = 180;
/** Angle between neighbouring values around the wheel. */
const STEP_DEG = 28.6;
const STEP_RAD = (STEP_DEG * Math.PI) / 180;
/** Settle spring: slightly underdamped so the wheel overshoots a touch. */
const STIFFNESS = 170;
const DAMPING = 21;
/** How far the wheel follows a drag past the first or last value. */
const OVERSCROLL = 0.3;
/** Seconds of release velocity carried into the throw. */
const THROW_SECONDS = 0.2;
const MAX_VELOCITY = 25;
/** Pointer travel (px) below which a press counts as a click. */
const CLICK_SLOP_PX = 4;

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Drag {
  pointerId: number;
  startX: number;
  lastX: number;
  lastTime: number;
  /** Position the drag would be at with no end resistance. */
  raw: number;
  /** Values per second. */
  velocity: number;
  moved: boolean;
  /** ViewBox units per screen pixel. */
  scale: number;
  centerX: number;
}

export interface AngleSelectorProps {
  value: number;
  onChange?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}

/**
 * Picks an angle by spinning a carousel of numbers. The values ride on an
 * unseen wheel; drag (or use the arrow keys) to turn one to the front.
 */
export function AngleSelector({
  value,
  onChange,
  min = 15,
  max = 70,
  step = 5,
  className = "",
}: AngleSelectorProps) {
  const values = useMemo(() => {
    const out: number[] = [];
    for (let v = min; v <= max; v += step) out.push(v);
    return out;
  }, [min, max, step]);
  const lastIndex = values.length - 1;

  const indexOf = useCallback(
    (v: number) => clamp(Math.round((v - min) / step), 0, lastIndex),
    [min, step, lastIndex],
  );

  /** Which value faces the front, as a fractional index while spinning. */
  const [pos, setPos] = useState(() => indexOf(value));
  const [dragging, setDragging] = useState(false);
  const posRef = useRef(pos);
  const emittedRef = useRef(value);
  const frameRef = useRef(0);
  const dragRef = useRef<Drag | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const commit = useCallback(
    (next: number) => {
      posRef.current = next;
      setPos(next);
      const facing = values[clamp(Math.round(next), 0, lastIndex)];
      if (facing !== emittedRef.current) {
        emittedRef.current = facing;
        onChangeRef.current?.(facing);
      }
    },
    [values, lastIndex],
  );

  const springTo = useCallback(
    (target: number, velocity = 0) => {
      cancelAnimationFrame(frameRef.current);
      if (prefersReducedMotion()) {
        commit(target);
        return;
      }
      let x = posRef.current;
      let v = clamp(velocity, -MAX_VELOCITY, MAX_VELOCITY);
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min((now - last) / 1000, 1 / 30);
        last = now;
        v += (-STIFFNESS * (x - target) - DAMPING * v) * dt;
        x += v * dt;
        if (Math.abs(x - target) < 0.002 && Math.abs(v) < 0.02) {
          commit(target);
          return;
        }
        commit(x);
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    },
    [commit],
  );

  // Follow a value changed from outside the component.
  useEffect(() => {
    if (value === emittedRef.current || dragRef.current) return;
    emittedRef.current = value;
    springTo(indexOf(value));
  }, [value, indexOf, springTo]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(frameRef.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      raw: posRef.current,
      velocity: 0,
      moved: false,
      scale: VIEW_W / rect.width,
      centerX: rect.left + rect.width / 2,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    if (Math.abs(e.clientX - drag.startX) > CLICK_SLOP_PX) drag.moved = true;
    // The surface under the pointer tracks it: arc length = pointer travel.
    const delta = -((dx * drag.scale) / R) / STEP_RAD;
    const dt = (e.timeStamp - drag.lastTime) / 1000;
    if (dt > 0) drag.velocity = 0.7 * (delta / dt) + 0.3 * drag.velocity;
    drag.raw += delta;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;

    let shown = drag.raw;
    if (shown < 0) shown *= OVERSCROLL;
    else if (shown > lastIndex)
      shown = lastIndex + (shown - lastIndex) * OVERSCROLL;
    commit(shown);
  };

  const endDrag = (e: PointerEvent<SVGSVGElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    const here = posRef.current;

    if (!cancelled && !drag.moved) {
      // A click turns the clicked value to the front.
      const x = clamp(((e.clientX - drag.centerX) * drag.scale) / R, -1, 1);
      springTo(clamp(Math.round(here + Math.asin(x) / STEP_RAD), 0, lastIndex));
      return;
    }
    // A pointer that paused before lifting carries no throw.
    const resting = e.timeStamp - drag.lastTime > 80;
    const velocity = cancelled || resting ? 0 : drag.velocity;
    const target = clamp(
      Math.round(here + velocity * THROW_SECONDS),
      0,
      lastIndex,
    );
    springTo(target, velocity);
  };

  const handleKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const current = indexOf(emittedRef.current);
    const targets: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      PageDown: current - 3,
      PageUp: current + 3,
      Home: 0,
      End: lastIndex,
    };
    if (!(e.key in targets)) return;
    e.preventDefault();
    springTo(clamp(targets[e.key], 0, lastIndex));
  };

  const facing = values[clamp(Math.round(pos), 0, lastIndex)];

  return (
    <svg
      viewBox={`${-VIEW_W / 2} ${-VIEW_H / 2} ${VIEW_W} ${VIEW_H}`}
      role="slider"
      tabIndex={0}
      aria-label="Board angle"
      aria-orientation="horizontal"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={facing}
      aria-valuetext={`${facing} degrees`}
      className={`block h-auto w-full touch-pan-y rounded-lg select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-strong ${
        dragging ? "cursor-grabbing" : "cursor-grab"
      } ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onKeyDown={handleKeyDown}
    >
      {values.map((v, i) => {
        const theta = (i - pos) * STEP_RAD;
        if (Math.abs(theta) >= Math.PI / 2) return null;
        const facingness = Math.cos(theta);
        // Numbers shrink and narrow as they turn away from the front.
        const size = 0.4 + 0.6 * facingness;
        // Only the value at the front is black; it greys out within one step.
        const atFront = Math.max(0, 1 - Math.abs(i - pos));
        return (
          <text
            key={v}
            transform={`translate(${(R * Math.sin(theta)).toFixed(2)} 0) scale(${(facingness * size).toFixed(4)} ${size.toFixed(4)})`}
            dy="0.36em"
            textAnchor="middle"
            fontSize={34}
            fill="#000"
            opacity={DIMMED + (1 - DIMMED) * atFront ** 2}
            pointerEvents="none"
            className="font-display font-bold"
          >
            {v}
          </text>
        );
      })}

      {/* Fixed carets marking the selected value */}
      <path
        d="M-6 -31h12l-6 7zM-6 31h12l-6 -7z"
        pointerEvents="none"
        className="fill-board"
      />
    </svg>
  );
}
