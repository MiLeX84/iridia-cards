import { LitElement, css, html, type PropertyValues } from "lit";
import { snap } from "../core/control";

/** Arrow, page and home/end keys for anything that acts as a slider. */
export function keyValue(e: KeyboardEvent, v: number, min: number, max: number, step: number) {
  const page = Math.max(step, (max - min) / 10);
  const to: Record<string, number> = {
    ArrowRight: v + step,
    ArrowUp: v + step,
    ArrowLeft: v - step,
    ArrowDown: v - step,
    PageUp: v + page,
    PageDown: v - page,
    Home: min,
    End: max,
  };
  return e.key in to ? snap(to[e.key], { min, max, step }) : undefined;
}

/**
 * A bar to drag, flat or upright. Tap to jump, drag to set. On a touch screen it
 * lets go when the finger scrolls the page instead. Fires `slide` while moving
 * and `commit` at the end.
 */
export class IridiaRange extends LitElement {
  static properties = {
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    vertical: { type: Boolean, reflect: true },
    disabled: { type: Boolean, reflect: true },
    off: { type: Boolean, reflect: true },
    knob: { type: Boolean, reflect: true },
    label: { type: String },
    text: { type: String },
    drag: { state: true },
  };

  value = 0;
  min = 0;
  max = 100;
  step = 1;
  vertical = false;
  disabled = false;
  off = false;
  knob = false;
  label = "";
  text = "";
  private drag?: number;

  private start?: { x: number; y: number; id: number; touch: boolean; moving: boolean };

  connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("role", "slider");
    this.addEventListener("pointerdown", this.down);
    this.addEventListener("pointermove", this.move);
    this.addEventListener("pointerup", this.up);
    this.addEventListener("pointercancel", this.cancel);
    this.addEventListener("keydown", this.key);
  }

  protected updated(changed: PropertyValues): void {
    const v = this.drag ?? this.value;
    this.tabIndex = this.disabled ? -1 : 0;
    this.ariaValueMin = String(this.min);
    this.ariaValueMax = String(this.max);
    this.ariaValueNow = String(v);
    this.ariaValueText = this.text || null;
    this.ariaLabel = this.label;
    this.ariaDisabled = String(this.disabled);
    this.ariaOrientation = this.vertical ? "vertical" : "horizontal";
    const part = this.max > this.min ? (v - this.min) / (this.max - this.min) : 0;
    this.style.setProperty("--p", String(Math.min(1, Math.max(0, part))));
    if (changed.has("drag")) this.toggleAttribute("dragging", this.drag !== undefined);
  }

  private at(e: PointerEvent): number {
    const r = this.getBoundingClientRect();
    const rtl = getComputedStyle(this).direction === "rtl";
    const part = this.vertical
      ? 1 - (e.clientY - r.top) / r.height
      : rtl
        ? 1 - (e.clientX - r.left) / r.width
        : (e.clientX - r.left) / r.width;
    return snap(this.min + Math.min(1, Math.max(0, part)) * (this.max - this.min), this);
  }

  private send(type: "slide" | "commit", value: number): void {
    this.dispatchEvent(new CustomEvent(type, { detail: value }));
  }

  private slide(v: number): void {
    if (v === this.drag) return;
    this.drag = v;
    this.send("slide", v);
  }

  private down = (e: PointerEvent): void => {
    if (this.disabled || e.button) return;
    const touch = e.pointerType === "touch";
    this.start = { x: e.clientX, y: e.clientY, id: e.pointerId, touch, moving: !touch };
    if (!touch) {
      this.setPointerCapture(e.pointerId);
      this.slide(this.at(e));
    }
  };

  private move = (e: PointerEvent): void => {
    const s = this.start;
    if (!s || s.id !== e.pointerId) return;
    if (!s.moving) {
      const d = this.vertical ? Math.abs(e.clientY - s.y) : Math.abs(e.clientX - s.x);
      if (d < 6) return;
      s.moving = true;
      this.setPointerCapture(e.pointerId);
    }
    this.slide(this.at(e));
  };

  private up = (e: PointerEvent): void => {
    if (!this.start || this.start.id !== e.pointerId) return;
    this.start = undefined;
    const v = this.at(e);
    this.drag = undefined;
    this.value = v;
    this.send("commit", v);
  };

  private cancel = (): void => {
    if (!this.start) return;
    this.start = undefined;
    this.drag = undefined;
    this.send("slide", this.value);
  };

  private key = (e: KeyboardEvent): void => {
    if (this.disabled) return;
    const v = keyValue(e, this.value, this.min, this.max, this.step);
    if (v === undefined) return;
    e.preventDefault();
    this.value = v;
    this.send("commit", v);
  };

  protected render(): unknown {
    return html`<i class="fill"></i><slot></slot>`;
  }

  static styles = css`
    :host {
      position: relative;
      display: block;
      height: 54px;
      overflow: hidden;
      border-radius: var(--ir-inner, 18px);
      background: var(--range-track, var(--ir-track));
      cursor: pointer;
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      -webkit-tap-highlight-color: transparent;
    }
    :host([vertical]) {
      touch-action: pan-x;
      height: 176px;
    }
    :host([disabled]) {
      cursor: default;
      opacity: 0.55;
    }
    :host(:focus-visible) {
      outline: 2px solid var(--ir-ink);
      outline-offset: 2px;
    }
    .fill {
      position: absolute;
      inset: 0;
      width: calc(var(--p) * 100%);
      background: var(--range-fill, var(--range-color, var(--ir-accent)));
      transition: width 0.25s ease-out;
    }
    :host([vertical]) .fill {
      inset: auto 0 0;
      width: auto;
      height: calc(var(--p) * 100%);
      transition: height 0.25s ease-out;
    }
    :host([dragging]) .fill {
      transition: none;
    }
    :host([off]) .fill {
      opacity: 0.25;
    }
    /* Colour scales show the whole range, with a line at the value. */
    :host([knob]) .fill {
      background: none;
      border-inline-end: 4px solid #fff;
      box-shadow: 2px 0 6px rgb(0 0 0 / 0.35);
      min-width: 6px;
      opacity: 1;
    }
    :host([knob][vertical]) .fill {
      border: 0;
      border-top: 4px solid #fff;
      box-shadow: 0 -2px 6px rgb(0 0 0 / 0.35);
    }
    ::slotted(*) {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    @media (prefers-reduced-motion: reduce) {
      .fill {
        transition: none !important;
      }
    }
  `;
}
