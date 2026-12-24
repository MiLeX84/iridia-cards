/** Made-up houses to begin with. */
import type { HouseConfig, View } from "./model";

type Start = Partial<HouseConfig> & { view: View };

export const STARTERS: { name: string; config: Start }[] = [
  {
    name: "Bungalow",
    config: { length: 12, depth: 8, wall_height: 2.5, roof_pitch: 35, view: "front_right" },
  },
  {
    name: "Two storeys",
    config: { length: 10, depth: 8, wall_height: 5.2, roof_pitch: 40, view: "front_right" },
  },
  {
    name: "Town house",
    config: { length: 6, depth: 10, wall_height: 8, roof_pitch: 45, view: "front_right" },
  },
  {
    name: "Low roof",
    config: { length: 14, depth: 9, wall_height: 2.8, roof_pitch: 8, view: "front_right" },
  },
  {
    name: "With a garage",
    config: {
      length: 11,
      depth: 8,
      wall_height: 5.2,
      roof_pitch: 38,
      view: "front_right",
      openings: [
        { wall: "front", kind: "window", at: 1.8, panes: 2 },
        { wall: "front", kind: "window", at: 4, panes: 2 },
        { wall: "front", kind: "door", at: 6.2 },
        { wall: "front", kind: "window", at: 9, width: 2, panes: 3 },
        ...[1.8, 4, 6.2, 9].map((at) => ({
          wall: "front" as const,
          kind: "window" as const,
          at,
          sill: 3.5,
          panes: 2,
        })),
        ...[1.8, 4.5].map((at) => ({
          wall: "right" as const,
          kind: "window" as const,
          at,
          sill: 3.5,
        })),
        { wall: "back", kind: "glass_door", at: 3, width: 2.4 },
        { wall: "back", kind: "window", at: 7.5, panes: 2 },
        ...[2, 5.5, 9].map((at) => ({
          wall: "back" as const,
          kind: "window" as const,
          at,
          sill: 3.5,
          panes: 2,
        })),
      ],
      equipment: [
        { kind: "box", name: "Garage", wall: "left", at: 4, width: 6, height: 2.6, deep: 3.4 },
      ],
    },
  },
];

/** What a starter replaces. Sensors, colours and values stay. */
export const STARTER_KEYS = [
  "length",
  "depth",
  "wall_height",
  "roof_pitch",
  "view",
  "openings",
  "panels",
  "equipment",
];
