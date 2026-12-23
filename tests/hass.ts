import type { Hass, HassEntity } from "../src/core/ha";

/** A made-up `hass` with the given states. */
export function fakeHass(
  states: Record<string, [state: string, attributes?: Record<string, unknown>]>,
  more: Partial<Hass> = {},
): Hass & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    states: Object.fromEntries(
      Object.entries(states).map(([entity_id, [state, attributes = {}]]): [string, HassEntity] => [
        entity_id,
        { entity_id, state, attributes, last_changed: "", last_updated: "" },
      ]),
    ),
    locale: { language: "en", number_format: "language", time_format: "24" },
    callService: (...args: unknown[]) => {
      calls.push(args);
      return Promise.resolve();
    },
    ...more,
    calls,
  };
}
