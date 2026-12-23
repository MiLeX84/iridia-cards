import { nothing, noChange, type ElementPart } from "lit";
import { AsyncDirective, directive } from "lit/async-directive.js";
import { fire, type Hass } from "./ha";
import { layer, type PopupConfig } from "./layer";

export interface ActionConfig {
  action: string;
  popup?: PopupConfig | string;
  confirmation?: unknown;
  [key: string]: unknown;
}

export interface Tappable {
  entity?: string;
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}

export type Gesture = "tap" | "hold" | "double_tap";

const isOn = (a?: ActionConfig): a is ActionConfig => !!a && a.action !== "none";

/**
 * Runs a tap, hold or double tap. `popup` is handled here; everything else goes
 * to Home Assistant, so toggle, navigate, perform-action, confirmation and the
 * rest behave exactly as on its own cards.
 */
export function run(el: HTMLElement, hass: Hass | undefined, item: Tappable, g: Gesture): void {
  const a = item[`${g}_action`];
  if (!isOn(a)) return;
  if (a.action === "popup") {
    if (typeof a.popup === "string") layer().openNamed(a.popup);
    else if (a.popup) layer().open(a.popup, { source: el, hass });
    return;
  }
  if (a.action === "more-info") {
    const entityId = (a.entity as string | undefined) ?? item.entity;
    if (entityId) fire(el, "hass-more-info", { entityId });
    return;
  }
  fire(el, "hass-action", { config: item, action: g });
}

/** Item with the actions filled in that it has when none are set. */
export const tappable = <T extends Tappable>(
  item: T,
  tap?: ActionConfig,
  hold?: ActionConfig,
): T => ({
  ...item,
  tap_action: item.tap_action ?? tap ?? (item.entity ? { action: "more-info" } : undefined),
  hold_action: item.hold_action ?? hold ?? (item.entity ? { action: "more-info" } : undefined),
});

export const canTap = (i: Tappable): boolean =>
  isOn(i.tap_action) || isOn(i.hold_action) || isOn(i.double_tap_action);

const HOLD_MS = 500;
const DOUBLE_MS = 250;

type Handler = (g: Gesture) => void;

class Press extends AsyncDirective {
  private el?: HTMLElement;
  private handler?: Handler;
  private double = false;
  private held = false;
  private holdTimer?: ReturnType<typeof setTimeout>;
  private tapTimer?: ReturnType<typeof setTimeout>;

  render(_handler: Handler | undefined, _double = false): unknown {
    return nothing;
  }

  override update(part: ElementPart, [handler, double]: [Handler | undefined, boolean?]): unknown {
    this.handler = handler;
    this.double = !!double;
    if (!this.el) {
      this.el = part.element as HTMLElement;
      this.el.addEventListener("pointerdown", this.down);
      this.el.addEventListener("click", this.click);
      for (const t of ["pointerup", "pointercancel", "pointerleave"])
        this.el.addEventListener(t, this.stop);
      // A long press on a phone would open the text menu.
      this.el.addEventListener("contextmenu", (e) => {
        if (this.held) e.preventDefault();
      });
    }
    return noChange;
  }

  override disconnected(): void {
    clearTimeout(this.holdTimer);
    clearTimeout(this.tapTimer);
  }

  private down = (e: PointerEvent): void => {
    this.held = false;
    clearTimeout(this.holdTimer);
    if (e.button) return;
    this.holdTimer = setTimeout(() => {
      this.held = true;
      this.handler?.("hold");
    }, HOLD_MS);
  };

  private stop = (): void => clearTimeout(this.holdTimer);

  private click = (e: Event): void => {
    e.stopPropagation();
    if (this.held) {
      this.held = false;
      return;
    }
    if (!this.double) {
      this.handler?.("tap");
      return;
    }
    if (this.tapTimer) {
      clearTimeout(this.tapTimer);
      this.tapTimer = undefined;
      this.handler?.("double_tap");
      return;
    }
    this.tapTimer = setTimeout(() => {
      this.tapTimer = undefined;
      this.handler?.("tap");
    }, DOUBLE_MS);
  };
}

/** Lit directive: tap, hold and double tap on one element. */
export const press = directive(Press);
