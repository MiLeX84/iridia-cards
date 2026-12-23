import type { ECharts } from "echarts";
import * as echarts from "echarts";
// ECharts 6 changed its default look; these cards keep the look of version 5.
import "echarts/theme/v5.js";
import dark from "./theme-dark.json";

echarts.registerTheme("v5-dark", dark);

export function getContainer(root: ShadowRoot): HTMLDivElement | null {
  return root.querySelector(".echarts-container") as HTMLDivElement | null;
}

export function hasSize(el: HTMLElement): boolean {
  return el.clientWidth > 0 && el.clientHeight > 0;
}

export function getAttachedInstance(el: HTMLElement): ECharts | undefined {
  try {
    return echarts.getInstanceByDom(el) as unknown as ECharts | undefined;
  } catch {
    return undefined;
  }
}

export function initChart(
  el: HTMLElement,
  theme: string | undefined,
  renderer: "canvas" | "svg",
): ECharts {
  return echarts.init(el, theme === "dark" ? "v5-dark" : "v5", { renderer }) as unknown as ECharts;
}

export function disposeChart(chart?: ECharts): void {
  if (!chart) return;
  try {
    chart.dispose();
  } catch {
    // ignore
  }
}

export function safeResize(chart: ECharts, el: HTMLElement): void {
  if (!hasSize(el)) return;
  try {
    chart.resize();
  } catch {
    // If resize throws, dispose and let caller recreate cleanly.
    disposeChart(chart);
  }
}
