import type { CardConfig, CardElement, Hass } from "./ha";

type Helpers = { createCardElement(config: CardConfig): CardElement };

let helpers: Promise<Helpers | undefined> | undefined;

/** Home Assistant's own card factory. */
export function cardHelpers(): Promise<Helpers | undefined> {
  const load = (window as { loadCardHelpers?: () => Promise<Helpers> }).loadCardHelpers;
  helpers ??= load ? load() : Promise.resolve(undefined);
  return helpers;
}

/**
 * Makes any card from its config. Inside Home Assistant this is `hui-card`, which
 * also handles visibility conditions and cards that load late.
 */
export async function createCard(
  config: CardConfig,
  hass: Hass | undefined,
  preview = false,
): Promise<CardElement> {
  if (!customElements.get("hui-card")) await cardHelpers();
  if (customElements.get("hui-card")) {
    const el = document.createElement("hui-card") as CardElement & {
      config?: CardConfig;
      preview?: boolean;
      load?(): void;
    };
    el.hass = hass;
    el.preview = preview;
    el.config = config;
    el.load?.();
    return el;
  }
  const el = document.createElement(config.type.replace(/^custom:/, "")) as CardElement;
  el.setConfig?.(config);
  el.hass = hass;
  return el;
}
