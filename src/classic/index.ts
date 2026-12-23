import { EchartsRawCard } from "./echarts-raw-card";
import { LiveStyleCard } from "./style-card";
import { WindyLiveCard } from "./windy-card";
import { MetEireannLiveCard } from "./met-eireann-card";
import "./flow-view";
import "./glance-card";
import "./rooms-card";
import "./tiles-card";

/**
 * The cards from before Iridia. Importing them keeps their old names working
 * (`custom:echarts-live-card`, `custom:live-…`). Four of them do something the
 * new cards do not, so they also have an Iridia name.
 */
export const CLASSIC = [
  {
    type: "iridia-chart",
    name: "Iridia Chart",
    description: "Any Apache ECharts chart, written as YAML with live Home Assistant data.",
    base: EchartsRawCard,
  },
  {
    type: "iridia-style",
    name: "Iridia Style",
    description: "Wraps any other card to change its background, border and CSS variables.",
    base: LiveStyleCard,
  },
  {
    type: "iridia-windy",
    name: "Iridia Windy Map",
    description: "The Windy.com weather map, with a scroll lock and a reset button.",
    base: WindyLiveCard,
  },
  {
    type: "iridia-met-eireann",
    name: "Iridia Met Éireann",
    description: "Hours, days and official warnings from the Irish weather service.",
    base: MetEireannLiveCard,
  },
];

for (const { type, base } of CLASSIC)
  if (!customElements.get(type))
    customElements.define(type, class extends (base as typeof HTMLElement) {});
