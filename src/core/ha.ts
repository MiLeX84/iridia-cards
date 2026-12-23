/** The parts of Home Assistant's `hass` object that the cards use. */

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

export interface HassArea {
  area_id: string;
  name: string;
  icon?: string | null;
  temperature_entity_id?: string | null;
  humidity_entity_id?: string | null;
}

export interface HassEntityRegistryEntry {
  entity_id: string;
  area_id?: string | null;
  device_id?: string | null;
  hidden?: boolean;
  entity_category?: string | null;
}

export type Unsubscribe = () => Promise<void> | void;

export interface Hass {
  states: Record<string, HassEntity>;
  themes?: { darkMode?: boolean; theme?: string };
  language?: string;
  locale?: { language: string; number_format?: string; time_format?: string };
  areas?: Record<string, HassArea>;
  devices?: Record<string, { area_id?: string | null }>;
  entities?: Record<string, HassEntityRegistryEntry>;
  config?: { currency?: string; unit_system?: Record<string, string>; time_zone?: string };
  user?: { name?: string };
  connection?: {
    subscribeMessage<T>(
      callback: (message: T) => void,
      message: Record<string, unknown>,
    ): Promise<Unsubscribe>;
  };
  localize?(key: string, ...args: unknown[]): string;
  formatEntityState?(entity: HassEntity, state?: string): string;
  callWS?<T>(message: Record<string, unknown>): Promise<T>;
  callService?(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
    target?: Record<string, unknown>,
  ): Promise<unknown>;
}

export interface CardConfig {
  type: string;
  [key: string]: unknown;
}

export type CardElement = HTMLElement & {
  hass?: Hass;
  setConfig?(config: CardConfig): void;
  getCardSize?(): number | Promise<number>;
};

export const domainOf = (id: string): string => id.split(".", 1)[0];

export const isUnavailable = (e?: HassEntity): boolean =>
  !e || e.state === "unavailable" || e.state === "unknown";

export const nameOf = (hass: Hass | undefined, id: string): string =>
  (hass?.states[id]?.attributes.friendly_name as string | undefined) ?? id;

/** Ids of the entities in an area, directly or through their device. */
export function areaEntities(hass: Hass, area: string): string[] {
  return Object.values(hass.entities ?? {})
    .filter((e) => {
      if (e.hidden || e.entity_category || !hass.states[e.entity_id]) return false;
      const own = e.area_id ?? (e.device_id ? hass.devices?.[e.device_id]?.area_id : undefined);
      return own === area;
    })
    .map((e) => e.entity_id);
}

/** First entities that match, for card previews. */
export function pick(hass: Hass | undefined, n: number, match: (e: HassEntity) => boolean) {
  const out: string[] = [];
  for (const e of Object.values(hass?.states ?? {})) {
    if (out.length >= n) break;
    if (match(e)) out.push(e.entity_id);
  }
  return out;
}

export function fire(el: EventTarget, type: string, detail?: unknown): void {
  el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}
