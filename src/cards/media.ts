import { css, html, nothing } from "lit";
import { tappable } from "../core/actions";
import {
  IridiaCard,
  commonOptions,
  headOptions,
  tapOptions,
  type BaseConfig,
  type CardInfo,
} from "../core/card";
import { controlOf } from "../core/control";
import { toNumber } from "../core/format";
import { domainOf, isUnavailable, nameOf, pick, type HassEntity } from "../core/ha";
import { dim, shell } from "../core/looks";
import { entity, flag, text } from "../core/options";

interface Config extends BaseConfig {
  entity: string;
  name?: string;
  artwork: boolean;
  artwork_background: boolean;
  controls: boolean;
  volume: boolean;
  progress: boolean;
  source: boolean;
  power: boolean;
  compact: boolean;
}

const CAN = {
  pause: 1,
  seek: 2,
  mute: 8,
  previous: 16,
  next: 32,
  on: 128,
  off: 256,
  step: 1024,
  source: 2048,
  play: 16384,
};

const clock = (s: number): string => {
  const m = Math.floor(s / 60);
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return m >= 60 ? `${Math.floor(m / 60)}:${p(m % 60)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};

export class IridiaMedia extends IridiaCard<Config> {
  static info: CardInfo = {
    type: "iridia-media",
    name: "Iridia Media",
    description: "What is playing, with artwork, buttons, a volume slider and sources.",
    options: [
      ...headOptions,
      entity("entity", "Player", ["media_player"], { required: true }),
      text("name", "Name"),
      flag("artwork", "Artwork", true),
      flag("artwork_background", "Artwork as background", false, "Blurred, behind the whole card."),
      flag("controls", "Buttons", true),
      flag("volume", "Volume slider", true),
      flag("progress", "Progress", true),
      flag("source", "Source list", false),
      flag("power", "Power button", false),
      flag("compact", "One row", false),
      ...commonOptions,
      ...tapOptions,
    ],
    stub: (hass) => ({
      entity:
        pick(
          hass,
          1,
          (e) =>
            domainOf(e.entity_id) === "media_player" && ["playing", "paused"].includes(e.state),
        )[0] ??
        pick(hass, 1, (e) => domainOf(e.entity_id) === "media_player")[0] ??
        "media_player.living_room",
    }),
    suggest: (_h, id) => (domainOf(id) === "media_player" ? { entity: id } : null),
    grid: { columns: 6, rows: "auto", min_columns: 3 },
  };

  static properties = {
    ...IridiaCard.properties,
    volume: { state: true },
    broken: { state: true },
  };

  private clock?: ReturnType<typeof setInterval>;
  private volume?: number;
  /** Artwork that did not load. */
  private broken?: string;

  protected watched(): string[] {
    return [this.config.entity];
  }

  protected heading(): string | undefined {
    return this.config.compact
      ? this.config.title
      : (this.config.title ?? this.config.name ?? nameOf(this.hass, this.config.entity));
  }

  protected defaultIcon(): string {
    return "mdi:music";
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.clock = setInterval(() => {
      const e = this.hass?.states[this.config?.entity ?? ""];
      if (e?.state === "playing" && this.config.progress && !document.hidden) this.requestUpdate();
    }, 1000);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.clock);
  }

  private can(e: HassEntity, what: keyof typeof CAN): boolean {
    return !!((toNumber(e.attributes.supported_features) ?? 0) & CAN[what]);
  }

  private call(service: string, data?: Record<string, unknown>): void {
    void this.hass?.callService?.("media_player", service, data, {
      entity_id: this.config.entity,
    });
  }

  protected extra(): unknown {
    const e = this.hass?.states[this.config.entity];
    return this.config.power && e ? this.powerButton(e) : nothing;
  }

  private powerButton(e: HassEntity) {
    const on = e.state !== "off" && !isUnavailable(e);
    if (!this.can(e, on ? "off" : "on")) return nothing;
    return html`<button
      class="icon"
      aria-label=${on ? "Turn off" : "Turn on"}
      aria-pressed=${on}
      @click=${() => this.call(on ? "turn_off" : "turn_on")}
    >
      <ha-icon .icon=${"mdi:power"}></ha-icon>
    </button>`;
  }

  protected body(): unknown {
    const c = this.config;
    const e = this.hass?.states[c.entity];
    if (!e) return this.note(`${c.entity} was not found.`);
    const a = e.attributes;
    const asleep = isUnavailable(e) || ["off", "standby"].includes(e.state);
    const idle = asleep || e.state === "idle";
    const title = (a.media_title as string) || (this.hass?.formatEntityState?.(e) ?? e.state);
    const by =
      (a.media_artist as string) ||
      (a.media_series_title as string) ||
      (a.app_name as string) ||
      (a.source as string) ||
      "";
    const pic = idle ? undefined : (a.entity_picture_local ?? a.entity_picture);
    const art =
      typeof pic === "string" && pic !== this.broken && !/["'()\\]/.test(pic) ? pic : undefined;
    const playing = e.state === "playing" || e.state === "buffering";
    const main = tappable({ entity: c.entity });
    const text = html`<button class="what" ${this.press(main)}>
      <b class="one">${title}</b>
      ${by ? html`<span class="soft one">${by}</span>` : nothing}
    </button>`;
    const buttons =
      c.controls && (idle ? !asleep && this.can(e, "play") : true)
        ? html`<div class="ctl">
            ${
              !idle && this.can(e, "previous")
                ? html`<button
                    aria-label="Previous"
                    @click=${() => this.call("media_previous_track")}
                  >
                    <ha-icon .icon=${"mdi:skip-previous"}></ha-icon>
                  </button>`
                : nothing
            }
            <button
              class="main"
              aria-label=${playing ? "Pause" : "Play"}
              @click=${() => this.call("media_play_pause")}
            >
              <ha-icon .icon=${playing ? "mdi:pause" : "mdi:play"}></ha-icon>
            </button>
            ${
              !idle && this.can(e, "next")
                ? html`<button aria-label="Next" @click=${() => this.call("media_next_track")}>
                    <ha-icon .icon=${"mdi:skip-next"}></ha-icon>
                  </button>`
                : nothing
            }
          </div>`
        : nothing;
    const cover = art
      ? html`<img src=${art} alt="" @error=${() => (this.broken = art)} />`
      : html`<span class="blank"
          ><ha-icon .icon=${idle ? "mdi:speaker-off" : "mdi:music"}></ha-icon
        ></span>`;
    return html`
      ${
        c.artwork_background && art
          ? html`<i class="back" style="background-image:url('${art}')"></i>`
          : nothing
      }
      ${
        c.compact
          ? html`<div class="row">
              ${c.artwork ? html`<div class="art small">${cover}</div>` : nothing} ${text}
              ${buttons}
            </div>`
          : html`${c.artwork && !(idle && !art) ? html`<div class="art">${cover}</div>` : nothing}
            ${text}${c.progress ? this.progress(e) : nothing}${buttons}`
      }
      ${c.volume && !asleep ? this.loudness(e) : nothing} ${c.source ? this.sources(e) : nothing}
    `;
  }

  /** A slider, or minus and plus for players that only take steps. */
  private loudness(e: HassEntity) {
    const vol = controlOf(this.hass, this.config.entity);
    const level = this.volume ?? vol?.value;
    const steps = level === undefined && this.can(e, "step");
    if (!vol || (level === undefined && !steps)) return nothing;
    const muted = e.attributes.is_volume_muted === true;
    const button = (label: string, icon: string, service: string, data?: Record<string, unknown>) =>
      html`<button aria-label=${label} @click=${() => this.call(service, data)}>
        <ha-icon .icon=${icon}></ha-icon>
      </button>`;
    const mute = this.can(e, "mute")
      ? button(
          muted ? "Unmute" : "Mute",
          muted ? "mdi:volume-off" : "mdi:volume-mute",
          "volume_mute",
          { is_volume_muted: !muted },
        )
      : nothing;
    if (steps)
      return html`<div class="vol steps">
        ${button("Volume down", "mdi:volume-minus", "volume_down")}${mute}${button(
          "Volume up",
          "mdi:volume-plus",
          "volume_up",
        )}
      </div>`;
    return html`<div class="vol">
      <iridia-range
        style="height:44px;--range-color:${this.dark ? dim("var(--ir-accent)") : "var(--ir-accent)"}"
        label="Volume"
        .value=${level}
        .off=${!vol.on}
        @slide=${(ev: CustomEvent<number>) => (this.volume = ev.detail)}
        @commit=${(ev: CustomEvent<number>) => {
          this.volume = ev.detail;
          vol.set(ev.detail);
          setTimeout(() => (this.volume = undefined), 2500);
        }}
        ><span class="in">
          <ha-icon .icon=${vol.on ? "mdi:volume-high" : "mdi:volume-off"}></ha-icon>
          <b class="num">${level}%</b>
        </span></iridia-range
      >${mute}
    </div>`;
  }

  private progress(e: HassEntity) {
    const a = e.attributes;
    const length = toNumber(a.media_duration);
    let at = toNumber(a.media_position);
    if (!length || at === undefined) return nothing;
    const since = Date.parse(String(a.media_position_updated_at));
    if (e.state === "playing" && Number.isFinite(since)) at += (Date.now() - since) / 1000;
    at = Math.min(length, Math.max(0, at));
    return html`<div class="prog">
      <iridia-range
        class="thin"
        label="Position"
        .disabled=${!this.can(e, "seek")}
        .max=${length}
        .value=${at}
        .text=${clock(at)}
        @commit=${(ev: CustomEvent<number>) => this.call("media_seek", { seek_position: ev.detail })}
      ></iridia-range>
      <span class="soft num">${clock(at)}</span><span class="soft num">${clock(length)}</span>
    </div>`;
  }

  private sources(e: HassEntity) {
    const list = e.attributes.source_list as string[] | undefined;
    if (!list?.length || !this.can(e, "source")) return nothing;
    return html`<div class="seg" role="group" aria-label="Source">
      ${list.map(
        (s) =>
          html`<button
            aria-pressed=${s === e.attributes.source}
            @click=${() => this.call("select_source", { source: s })}
          >
            ${s}
          </button>`,
      )}
    </div>`;
  }

  static styles = [
    shell,
    css`
      .back {
        position: absolute;
        inset: 0;
        z-index: -1;
        border-radius: inherit;
        background-size: cover;
        background-position: center;
        filter: blur(26px) saturate(1.3) brightness(0.55);
        clip-path: inset(0 round var(--ir-radius));
      }
      :host([light]) .back {
        filter: blur(26px) saturate(1.3) brightness(1.5) opacity(0.5);
      }
      ha-card {
        isolation: isolate;
      }
      .art {
        height: 150px;
        flex: 1 1 150px;
        border-radius: var(--ir-inner);
        overflow: hidden;
        background: var(--ir-track);
      }
      .art img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .art.small {
        flex: none;
        width: 58px;
        height: 58px;
        border-radius: 14px;
      }
      .blank {
        display: grid;
        place-items: center;
        height: 100%;
        color: var(--ir-soft);
      }
      .row {
        display: flex;
        align-items: center;
        gap: 14px;
      }
      .what {
        display: grid;
        flex: 0 1 auto;
        border-radius: 8px;
      }
      .row .what {
        flex: 1;
      }
      .what b {
        font-size: 16px;
        font-weight: 600;
      }
      .ctl {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
      }
      .row .ctl {
        gap: 6px;
      }
      .ctl button {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: var(--ir-track);
        display: grid;
        place-items: center;
      }
      .row .ctl button {
        width: 44px;
        height: 44px;
      }
      .ctl .main {
        background: var(--ir-accent);
        color: var(--ir-on-accent);
      }
      .ctl:not(.row *) .main {
        width: 60px;
        height: 60px;
        --mdc-icon-size: 28px;
      }
      .vol {
        display: flex;
        gap: 8px;
      }
      .vol iridia-range {
        flex: 1;
      }
      .vol button {
        flex: none;
        width: 44px;
        height: 44px;
        border-radius: 14px;
        background: var(--ir-track);
        display: grid;
        place-items: center;
      }
      .vol.steps button {
        flex: 1;
      }
      .in {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 14px;
        font-weight: 600;
      }
      .in b {
        margin-inline-start: auto;
      }
      .prog {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 2px;
      }
      .prog .soft {
        font-size: 13px;
      }
      .thin {
        grid-column: 1 / -1;
        height: 8px;
        border-radius: 4px;
        opacity: 1 !important;
      }
    `,
  ];
}
