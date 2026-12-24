import { CARDS } from "./cards";
import { IridiaView } from "./cards/view";
import { CLASSIC } from "./classic";
import type { Hass } from "./core/ha";
import { IridiaEditor } from "./core/editor";
import { IridiaLayer, layer, listen } from "./core/layer";
import { IridiaCardList } from "./elements/card-list";
import { IridiaDial } from "./elements/dial";
import { IridiaRange } from "./elements/range";
import { IridiaSelect } from "./elements/select";

const DOCS = "https://github.com/MiLeX84/iridia-cards";

const define = (tag: string, cls: CustomElementConstructor): void => {
  if (!customElements.get(tag)) customElements.define(tag, cls);
};

define("iridia-range", IridiaRange);
define("iridia-select", IridiaSelect);
define("iridia-dial", IridiaDial);
define("iridia-card-list", IridiaCardList);
define("iridia-editor", IridiaEditor);
define("iridia-layer", IridiaLayer);
for (const card of CARDS) define(card.info.type, card as unknown as CustomElementConstructor);
define("iridia-view", IridiaView);

interface PickerEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL: string;
  getEntitySuggestion?(hass: Hass, entity: string): unknown;
}

const w = window as unknown as { customCards?: PickerEntry[] };
w.customCards ??= [];
for (const { info } of CARDS)
  w.customCards.push({
    type: info.type,
    name: info.name,
    description: info.description,
    preview: info.type !== "iridia-popup",
    documentationURL: `${DOCS}#${info.type}`,
    getEntitySuggestion: info.suggest
      ? (hass, entity) => {
          const config = info.suggest!(hass, entity);
          return config && { config: { type: `custom:${info.type}`, ...config } };
        }
      : undefined,
  });
for (const { type, name, description } of CLASSIC)
  w.customCards.push({ type, name, description, documentationURL: `${DOCS}#${type}` });

listen();
// Windows that were open before a reload come back by themselves.
void customElements.whenDefined("home-assistant").then(() => {
  const ready = () =>
    (document.querySelector("home-assistant") as { hass?: Hass } | null)?.hass
      ? layer()
      : setTimeout(ready, 500);
  ready();
});

console.info(
  `%c Iridia %c ${typeof __CARD_VERSION__ === "undefined" ? "dev" : __CARD_VERSION__} `,
  "background:#ffb454;color:#1d1408;border-radius:4px 0 0 4px;font-weight:700",
  "background:#0c1e28;color:#fff;border-radius:0 4px 4px 0",
);
