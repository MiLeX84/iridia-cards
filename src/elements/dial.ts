import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { snap } from "../core/control";
import { keyValue } from "./range";

const START = 135;
const SWEEP = 270;
const R = 100;

const point = (deg: number, r: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [130 + r * Math.cos(a), 130 + r * Math.sin(a)];
};
const f = (n: number) => n.toFixed(2);

export const arc = (from: number, to: number, r = R): string => {
  const [x, y] = point(from, r);
  const [p, q] = point(to, r);
  return `M${f(x)} ${f(y)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${f(p)} ${f(q)}`;
};

/** Part 0..1 of the dial under a point, or undefined in the gap at the bottom. */
export function partAt(dx: number, dy: number): number | undefined {
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const from = (deg - START + 360) % 360;
  return from <= SWEEP ? from / SWEEP : undefined;
}

/** A round slider. Only the ring takes the finger, so the page scrolls past the middle. */
export class IridiaDial extends LitElement {
  static properties = {
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    mark: { type: Number },
    disabled: { type: Boolean, reflect: true },
    off: { type: Boolean, reflect: true },
    ticks: { type: Boolean },
    glow: { type: Boolean },
    readonly: { type: Boolean },
    label: { type: String },
    text: { type: String },
    drag: { state: true },
  };

  value?: number;
  min = 0;
  max = 100;
  step = 1;
  /** A second value on the ring, e.g. the room temperature. */
  mark?: number;
  disabled = false;
  off = false;
  ticks = true;
  glow = true;
  readonly = false;
  label = "";
  text = "";
  private drag?: number;

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("keydown", this.key);
  }

  protected updated(_c: PropertyValues): void {
    this.setAttribute("role", this.readonly ? "meter" : "slider");
    this.tabIndex = this.disabled || this.readonly ? -1 : 0;
    this.ariaValueMin = String(this.min);
    this.ariaValueMax = String(this.max);
    this.ariaValueNow = String(this.drag ?? this.value ?? this.min);
    this.ariaValueText = this.text || null;
    this.ariaLabel = this.label;
  }

  private send(type: "slide" | "commit", detail: number): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  private at(e: PointerEvent): number | undefined {
    const r = this.renderRoot.querySelector("svg")!.getBoundingClientRect();
    const k = 260 / r.width;
    const part = partAt((e.clientX - r.left) * k - 130, (e.clientY - r.top) * k - 130);
    if (part === undefined) return undefined;
    return snap(this.min + part * (this.max - this.min), this);
  }

  private down = (e: PointerEvent): void => {
    if (this.disabled || this.readonly || e.button) return;
    const first = this.at(e);
    if (first === undefined) return;
    e.preventDefault();
    const ring = e.currentTarget as Element;
    ring.setPointerCapture(e.pointerId);
    this.focus({ preventScroll: true });
    this.slide(first);
    const move = (m: Event) => {
      const v = this.at(m as PointerEvent);
      // Do not jump from one end to the other across the gap.
      if (v !== undefined && Math.abs(v - (this.drag ?? v)) < (this.max - this.min) / 2)
        this.slide(v);
    };
    const end = (m: Event) => {
      ring.removeEventListener("pointermove", move);
      ring.removeEventListener("pointerup", end);
      ring.removeEventListener("pointercancel", end);
      const v = this.drag;
      this.drag = undefined;
      if (v === undefined) return;
      if (m.type === "pointercancel") return this.send("slide", this.value ?? this.min);
      this.value = v;
      this.send("commit", v);
    };
    ring.addEventListener("pointermove", move);
    ring.addEventListener("pointerup", end);
    ring.addEventListener("pointercancel", end);
  };

  private slide(v: number): void {
    if (v === this.drag) return;
    this.drag = v;
    this.send("slide", v);
  }

  private key = (e: KeyboardEvent): void => {
    if (this.disabled || this.readonly) return;
    const v = keyValue(e, this.value ?? this.min, this.min, this.max, this.step);
    if (v === undefined) return;
    e.preventDefault();
    this.value = v;
    this.send("commit", v);
  };

  private deg(v: number): number {
    const part = this.max > this.min ? (v - this.min) / (this.max - this.min) : 0;
    return START + SWEEP * Math.min(1, Math.max(0, part));
  }

  protected render(): unknown {
    const v = this.drag ?? this.value;
    const end = v === undefined ? undefined : this.deg(v);
    const knob = end === undefined ? undefined : point(end, R);
    const mark = this.mark === undefined ? undefined : point(this.deg(this.mark), R);
    return html`<svg viewBox="0 0 260 236" aria-hidden="true">
        ${
          this.ticks
            ? Array.from({ length: 25 }, (_, i) => {
                const d = START + i * (SWEEP / 24);
                const [x1, y1] = point(d, 78);
                const [x2, y2] = point(d, i % 2 ? 82 : 85);
                return svg`<path class="tick" d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" />`;
              })
            : nothing
        }
        <path class="track" d=${arc(START, START + SWEEP)} />
        ${end === undefined ? nothing : svg`<path class="fill ${this.glow ? "glow" : ""}" d=${arc(START, Math.max(end, START + 0.1))} />`}
        ${mark ? svg`<circle class="mark" cx=${f(mark[0])} cy=${f(mark[1])} r="5" />` : nothing}
        ${knob && !this.readonly ? svg`<circle class="knob" cx=${f(knob[0])} cy=${f(knob[1])} r="15" />` : nothing}
        ${this.readonly ? nothing : svg`<path class="grab" d=${arc(START, START + SWEEP)} @pointerdown=${this.down} />`}
      </svg>
      <div class="mid"><slot></slot></div>`;
  }

  static styles = css`
    :host {
      position: relative;
      display: block;
      width: min(100%, 250px);
      margin: auto;
      border-radius: 40px;
      container-type: inline-size;
      -webkit-tap-highlight-color: transparent;
    }
    :host(:focus-visible) {
      outline: 2px solid var(--ir-ink);
      outline-offset: 4px;
    }
    svg {
      width: 100%;
      display: block;
      overflow: visible;
    }
    path {
      fill: none;
      stroke-width: 22;
      stroke-linecap: round;
    }
    .track {
      stroke: var(--ir-track);
    }
    .fill {
      stroke: var(--dial-color, var(--ir-accent));
    }
    .glow {
      filter: drop-shadow(0 0 9px var(--dial-color, var(--ir-accent)));
    }
    :host([off]) .fill {
      opacity: 0.35;
      filter: none;
    }
    .tick {
      stroke: var(--ir-soft);
      stroke-width: 1.5;
      opacity: 0.7;
    }
    .knob {
      fill: #fff;
      filter: drop-shadow(0 2px 5px rgb(0 0 0 / 0.35));
    }
    .mark {
      fill: var(--ir-ink);
      stroke: var(--ir-tint);
      stroke-width: 2;
    }
    .grab {
      stroke: transparent;
      stroke-width: 46;
      cursor: pointer;
      touch-action: none;
      pointer-events: stroke;
    }
    :host([disabled]) .grab {
      cursor: default;
    }
    .mid {
      position: absolute;
      inset: 0;
      display: grid;
      place-content: center;
      justify-items: center;
      text-align: center;
      pointer-events: none;
    }
  `;
}
