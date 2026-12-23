import { css } from "lit";
import { LiveFlowView } from "../classic/flow-view";
import { paletteVars, type Palette } from "../core/palettes";

/** Backdrops for `scene:`. Glass needs something behind it to show. */
export const SCENES = {
  dusk: "linear-gradient(170deg, #0f3a49 0%, #6b4a58 42%, #c8694f 68%, #f6b27a 100%)",
  night: "linear-gradient(170deg, #040a16 0%, #0b2038 50%, #17506a 100%)",
  day: "linear-gradient(170deg, #5fb4dc 0%, #b9e0ee 55%, #fdf1d8 100%)",
  forest: "linear-gradient(165deg, #0c2420 0%, #1f5247 50%, #8fae6b 100%)",
  ember: "linear-gradient(165deg, #1b1014 0%, #5a1f2b 55%, #d0643c 100%)",
  ocean: "linear-gradient(165deg, #06263a 0%, #0f5c7a 55%, #4fb7b0 100%)",
  slate: "linear-gradient(165deg, #12181d 0%, #26323a 60%, #45555f 100%)",
} as const;

interface Config {
  palette?: string | Palette;
  scene?: string;
  [key: string]: unknown;
}

/**
 * A view that fills the columns without holes and can paint a backdrop.
 *
 *   type: custom:iridia-view
 *   palette: cyber     # colours of everything on the page
 *   scene: dusk        # or any CSS background
 *   max_columns: 4
 */
export class IridiaView extends LiveFlowView {
  private painted: string[] = [];

  setConfig(config: Config): void {
    super.setConfig(config);
    const vars = paletteVars(config.palette);
    const s = config.scene;
    const css = s ? (SCENES[s as keyof typeof SCENES] ?? s) : "";
    if (css && !/[;{}<>]/.test(css)) vars["--iridia-scene"] = css;
    for (const k of this.painted) if (!(k in vars)) this.style.removeProperty(k);
    for (const [k, v] of Object.entries(vars)) this.style.setProperty(k, v);
    this.painted = Object.keys(vars);
  }

  static styles = css`
    ${LiveFlowView.styles}
    :host::before {
      content: "";
      position: fixed;
      inset: 0;
      z-index: -1;
      background: var(--iridia-scene, none);
      background-size: cover;
      background-position: center;
      pointer-events: none;
    }
    :host {
      color: var(--primary-text-color);
      isolation: isolate;
    }
  `;
}
