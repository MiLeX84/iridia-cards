import { describe, expect, it } from "vitest";
import { placeList, stepOption } from "../src/elements/select";

const screen = { width: 400, height: 800 };

describe("where the list of a drop-down goes", () => {
  it("below its box, as wide as the box", () => {
    const at = placeList({ left: 20, top: 100, bottom: 160, width: 300 }, 200, screen);
    expect(at).toMatchObject({ left: 20, width: 300, top: 166 });
  });
  it("above its box when there is no room below", () => {
    const at = placeList({ left: 20, top: 700, bottom: 760, width: 300 }, 200, screen);
    expect(at.top).toBeUndefined();
    expect(at.bottom).toBe(106);
  });
  it("gets a limit when it is longer than the screen", () => {
    const at = placeList({ left: 20, top: 300, bottom: 360, width: 300 }, 2000, screen);
    expect(at.top! + at.max).toBeLessThanOrEqual(800);
  });
  it("stays on the screen and is never too narrow", () => {
    const at = placeList({ left: 330, top: 100, bottom: 160, width: 60 }, 200, screen);
    expect(at.width).toBe(180);
    expect(at.left + at.width).toBeLessThanOrEqual(392);
  });
});

describe("keys in a drop-down", () => {
  it("stop at the first and the last option", () => {
    expect(stepOption("ArrowDown", 0, 3)).toBe(1);
    expect(stepOption("ArrowDown", 2, 3)).toBe(2);
    expect(stepOption("ArrowUp", 0, 3)).toBe(0);
    expect(stepOption("End", 0, 3)).toBe(2);
    expect(stepOption("a", 0, 3)).toBeUndefined();
  });
});
