import { LitElement, css, html, nothing } from "lit";

/** Where a list of `height` goes: below the box it belongs to, or above when there is more room. */
export function placeList(
  box: { left: number; top: number; bottom: number; width: number },
  height: number,
  screen: { width: number; height: number },
): { left: number; width: number; top?: number; bottom?: number; max: number } {
  const gap = 6;
  const edge = 8;
  const width = Math.min(Math.max(box.width, 180), screen.width - 2 * edge);
  const left = Math.min(Math.max(edge, box.left), screen.width - edge - width);
  const under = screen.height - box.bottom - gap - edge;
  const over = box.top - gap - edge;
  return height <= under || under >= over
    ? { left, width, top: box.bottom + gap, max: Math.max(100, under) }
    : { left, width, bottom: screen.height - box.top + gap, max: Math.max(100, over) };
}

/** Which option comes next for a key, or undefined when the key does nothing. */
export function stepOption(key: string, at: number, count: number): number | undefined {
  const to: Record<string, number> = {
    ArrowDown: Math.min(count - 1, at + 1),
    ArrowUp: Math.max(0, at - 1),
    Home: 0,
    End: count - 1,
  };
  return to[key];
}

export interface Choice {
  value: string;
  label: string;
}

/**
 * A drop-down that looks like the cards. It lies unseen over the thing that opens it, and
 * its list is above everything else on the page. Fires `choose` with the new value.
 */
export class IridiaSelect extends LitElement {
  static properties = {
    options: { attribute: false },
    value: { type: String },
    label: { type: String },
    open: { type: Boolean, reflect: true },
  };

  options: Choice[] = [];
  value = "";
  label = "";
  open = false;
  private typed = "";
  private typing?: ReturnType<typeof setTimeout>;

  connectedCallback(): void {
    super.connectedCallback();
    this.role = "combobox";
    this.ariaHasPopup = "listbox";
    this.tabIndex = 0;
    this.addEventListener("click", this.tap);
    this.addEventListener("keydown", this.key);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.tap);
    this.removeEventListener("keydown", this.key);
    this.hide(false);
  }

  protected updated(): void {
    this.ariaLabel = this.label;
    this.ariaExpanded = String(this.open);
    this.ariaValueText = this.options.find((o) => o.value === this.value)?.label ?? this.value;
  }

  private get items(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>("[role=option]")];
  }

  private async show(): Promise<void> {
    if (this.open || !this.options.length) return;
    this.open = true;
    await this.updateComplete;
    const cover = this.renderRoot.querySelector<HTMLElement>(".cover");
    const list = this.renderRoot.querySelector<HTMLElement>(".list");
    if (!cover || !list) return;
    // Above everything, also above a pop-up. An old browser shows it where it is.
    cover.showPopover?.();
    const at = placeList(this.getBoundingClientRect(), list.scrollHeight + 2, {
      width: innerWidth,
      height: innerHeight,
    });
    Object.assign(list.style, {
      left: `${at.left}px`,
      width: `${at.width}px`,
      top: at.top === undefined ? "auto" : `${at.top}px`,
      bottom: at.bottom === undefined ? "auto" : `${at.bottom}px`,
      maxHeight: `${at.max}px`,
    });
    window.addEventListener("resize", this.gone);
    const now = Math.max(
      0,
      this.options.findIndex((o) => o.value === this.value),
    );
    this.items[now]?.focus();
  }

  private hide(focus = true): void {
    if (!this.open) return;
    this.open = false;
    window.removeEventListener("resize", this.gone);
    if (focus) this.focus({ preventScroll: true });
  }

  private gone = (): void => this.hide(false);

  private choose(value: string): void {
    this.hide();
    if (value !== this.value)
      this.dispatchEvent(new CustomEvent<string>("choose", { detail: value }));
  }

  private tap = (e: Event): void => {
    // What happens in the list must not reach the tile or the pop-up behind it.
    e.stopPropagation();
    const path = e.composedPath() as HTMLElement[];
    const item = this.items.find((i) => path.includes(i));
    if (item) this.choose(this.options[this.items.indexOf(item)].value);
    else if (this.open) this.hide();
    else void this.show();
  };

  private key = (e: KeyboardEvent): void => {
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (!this.open) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) {
        stop();
        void this.show();
      }
      return;
    }
    const items = this.items;
    const at = items.indexOf(this.shadowRoot!.activeElement as HTMLElement);
    const next = stepOption(e.key, at, items.length);
    if (e.key === "Escape" || e.key === "Tab") {
      stop();
      this.hide();
    } else if (e.key === "Enter" || (e.key === " " && !this.typed)) {
      stop();
      if (at >= 0) this.choose(this.options[at].value);
    } else if (next !== undefined) {
      stop();
      items[next]?.focus();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      stop();
      // Letters jump to the option that starts with them.
      this.typed += e.key.toLowerCase();
      clearTimeout(this.typing);
      this.typing = setTimeout(() => (this.typed = ""), 700);
      const hit = this.options.findIndex((o) => o.label.toLowerCase().startsWith(this.typed));
      items[hit]?.focus();
    }
  };

  protected render(): unknown {
    if (!this.open) return nothing;
    return html`<div class="cover" popover="manual" @wheel=${this.wheel}>
      <div class="list" role="listbox" aria-label=${this.label}>
        ${this.options.map(
          (o) =>
            html`<button role="option" tabindex="-1" aria-selected=${o.value === this.value}>
              <span>${o.label}</span>
              ${
                o.value === this.value
                  ? html`<svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>`
                  : nothing
              }
            </button>`,
        )}
      </div>
    </div>`;
  }

  /** Scrolling the page closes the list, scrolling the list does not. */
  private wheel = (e: WheelEvent): void => {
    if (e.target === e.currentTarget) this.hide();
  };

  static styles = css`
    :host {
      display: block;
      outline: none;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .cover {
      position: fixed;
      inset: 0;
      z-index: 100001;
      width: auto;
      height: auto;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      overflow: hidden;
      cursor: default;
      touch-action: none;
    }
    .list {
      --ink: var(--ir-ink, var(--primary-text-color, #f4f8f8));
      --tint: var(--ir-tint, var(--card-background-color, #14161c));
      --mark: var(--c, var(--ir-accent, var(--primary-color, #ffb454)));
      position: fixed;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 6px;
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: pan-y;
      scrollbar-width: thin;
      scrollbar-color: color-mix(in srgb, var(--ink) 30%, transparent) transparent;
      color: var(--ink);
      font-size: 14px;
      border: 1px solid color-mix(in srgb, var(--ir-edge, var(--ink)) 26%, transparent);
      border-radius: min(18px, var(--ir-radius, 18px));
      background: color-mix(in srgb, var(--ink) 7%, var(--tint));
      box-shadow: 0 14px 40px rgb(0 0 0 / 0.45);
      animation: open 0.16s ease-out;
    }
    button {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 8px 12px;
      border: 0;
      border-radius: 12px;
      outline: none;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 500;
      text-align: start;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    button[aria-selected="true"] {
      font-weight: 700;
      background: color-mix(in srgb, var(--mark) 24%, transparent);
    }
    button:focus-visible {
      box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ink) 70%, transparent);
    }
    @media (hover: hover) {
      button:hover {
        background: color-mix(in srgb, var(--ink) 13%, transparent);
      }
      button[aria-selected="true"]:hover {
        background: color-mix(in srgb, var(--mark) 34%, transparent);
      }
    }
    svg {
      flex: none;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: color-mix(in srgb, var(--mark) 75%, var(--ink));
      stroke-width: 2.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    @keyframes open {
      from {
        opacity: 0;
        translate: 0 -6px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .list {
        animation: none;
      }
    }
  `;
}
