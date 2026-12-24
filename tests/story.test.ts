import { describe, expect, it } from "vitest";
import { story, wayOf } from "../src/house/story";

const none = { solar: 0, grid: 0, battery: 0, home: 0, car: 0 };
const say = (p: Partial<typeof none>, grid = true) => {
  const s = story({ ...none, ...p }, 50, (w) => `${Math.abs(w)} W`, grid);
  return [s.lead, s.rest].filter(Boolean).join(", ");
};

describe("the way the power goes", () => {
  it("knows both ways, and rest", () => {
    expect(wayOf("grid", 900, 50)?.word).toBe("Importing");
    expect(wayOf("grid", -900, 50)?.word).toBe("Exporting");
    expect(wayOf("battery", 900, 50)?.word).toBe("Discharging");
    expect(wayOf("battery", -900, 50)?.word).toBe("Charging");
    expect(wayOf("car", 900, 50)?.word).toBe("Charging");
    expect(wayOf("car", -900, 50)?.word).toBe("Giving");
    expect(wayOf("grid", -49, 50)).toBeUndefined();
    expect(wayOf("battery", 50, 50)).toBeDefined();
  });
});

describe("the line about what goes on", () => {
  it("says who covers the house when the grid rests", () => {
    expect(say({ solar: 2500, home: 1300, battery: -1200, grid: 10 })).toBe(
      "Solar covers the house, battery charging",
    );
    expect(say({ battery: 900, home: 900 })).toBe("Battery covers the house");
    expect(say({ solar: 500, battery: 900, home: 1400 })).toBe("Solar and battery cover the house");
    expect(say({ solar: 9000, battery: -1000, car: 7000, home: 1000 })).toBe(
      "Solar covers the house, battery and car charging",
    );
    expect(say({ solar: 500, battery: 300, car: -900, home: 1700 })).toBe(
      "Solar, battery and car cover the house",
    );
  });
  it("starts with the grid when it is in use", () => {
    expect(say({ grid: 2100, home: 2100 })).toBe("Importing 2100 W");
    expect(say({ grid: 5600, battery: -4700, home: 900 })).toBe(
      "Importing 5600 W, battery charging",
    );
    expect(say({ grid: 3000, battery: 4000, car: 6500, home: 500 })).toBe(
      "Importing 3000 W, battery discharging, car charging",
    );
    expect(say({ solar: 5000, grid: -3000, home: 2000 })).toBe("Exporting 3000 W");
    expect(say({ grid: -3000, battery: 3500, home: 500 })).toBe(
      "Exporting 3000 W, battery discharging",
    );
  });
  it("does not claim more than the sensors say", () => {
    expect(say({ solar: 2500, home: 1300 }, false)).toBe("Solar gives power");
    expect(say({ home: 300 })).toBe("All quiet");
    expect(say({ battery: -300 })).toBe("Battery charging");
  });
});
