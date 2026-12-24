/** What the power does right now, in words. */

export interface Watts {
  solar: number;
  /** Above zero: from the grid. */
  grid: number;
  /** Above zero: the battery gives. */
  battery: number;
  home: number;
  /** Above zero: the car takes. */
  car: number;
}

export interface Way {
  arrow?: "up" | "down" | "left" | "right";
  word: string;
}

type Both = "grid" | "battery" | "car";

const WAYS: Record<Both, [above: Way, below: Way]> = {
  grid: [
    { arrow: "left", word: "Importing" },
    { arrow: "right", word: "Exporting" },
  ],
  battery: [
    { arrow: "down", word: "Discharging" },
    { arrow: "up", word: "Charging" },
  ],
  car: [
    { arrow: "up", word: "Charging" },
    { arrow: "down", word: "Giving" },
  ],
};

/** Which way the power goes, for the three that can go both ways. Undefined: it rests. */
export function wayOf(kind: Both, w: number, least: number): Way | undefined {
  return Math.abs(w) < least ? undefined : WAYS[kind][w > 0 ? 0 : 1];
}

export type StoryTone = "import" | "export" | "solar" | "battery" | "car";

/** One short line. `lead` is the main thing, with a colour that belongs to it. */
export function story(
  p: Watts,
  least: number,
  show: (w: number) => string,
  hasGrid = true,
): { lead: string; tone?: StoryTone; rest: string } {
  const givers = (["solar", "battery", "car"] as const).filter(
    (k) => p[k] * (k === "car" ? -1 : 1) >= least,
  );
  const takers = [...(p.battery <= -least ? ["battery"] : []), ...(p.car >= least ? ["car"] : [])];
  const rest = takers.length ? [`${takers.join(" and ")} charging`] : [];
  if (Math.abs(p.grid) >= least) {
    const out = p.grid < 0;
    if (p.battery >= least) rest.unshift("battery discharging");
    if (p.car <= -least) rest.push("car giving power");
    return {
      lead: `${out ? "Exporting" : "Importing"} ${show(p.grid)}`,
      tone: out ? "export" : "import",
      rest: rest.join(", "),
    };
  }
  if (!givers.length) {
    const lead = rest.shift();
    return { lead: lead ? lead[0].toUpperCase() + lead.slice(1) : "All quiet", rest: "" };
  }
  const names =
    givers.length > 1
      ? `${givers.slice(0, -1).join(", ")} and ${givers[givers.length - 1]}`
      : givers[0];
  // Without a grid sensor nobody knows whether that is all the house needs.
  const does = hasGrid
    ? givers.length > 1
      ? "cover the house"
      : "covers the house"
    : givers.length > 1
      ? "give power"
      : "gives power";
  return {
    lead: `${names[0].toUpperCase()}${names.slice(1)} ${does}`,
    tone: givers[0],
    rest: rest.join(", "),
  };
}
