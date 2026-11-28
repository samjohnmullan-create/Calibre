import { describe, it, expect } from "vitest";
import { DEFAULT_PREFS, INTENTS, parsePrefs, prefsForIntent, toggleFeature } from "@/lib/ek/theme";

describe("workspace preferences", () => {
  it("new members default to dark Basalt & Magma", () => {
    expect(DEFAULT_PREFS.theme).toBe("hearth");
    expect(DEFAULT_PREFS.mode).toBe("dark");
    for (const raw of [null, undefined, "", "dark"]) {
      expect(parsePrefs(raw).theme).toBe("hearth");
      expect(parsePrefs(raw).mode).toBe("dark");
    }
  });
  it("every onboarding intent retains dark Basalt & Magma by default", () => {
    for (const intent of INTENTS) {
      const prefs = prefsForIntent(intent.id);
      expect(prefs.theme).toBe("hearth");
      expect(prefs.mode).toBe("dark");
    }
  });
  it("preserves an explicitly saved theme and light mode", () => {
    const prefs = parsePrefs(JSON.stringify({ theme: "ink", mode: "light" }));
    expect(prefs.theme).toBe("ink");
    expect(prefs.mode).toBe("light");
  });
  it("an initially excluded section can be enabled and persists", () => {
    const p = prefsForIntent("writer");
    const features = toggleFeature(p.features, "atlas", true);
    expect(parsePrefs(JSON.stringify({ ...p, features })).features.atlas).toBe(true);
    expect(p.features.atlas).toBe(false);
    expect(features.write).toBe(true);
  });
  it("sections can be switched off and back on without changing other choices", () => {
    const p = prefsForIntent("world");
    const off = toggleFeature(p.features, "timeline", false);
    expect(parsePrefs(JSON.stringify({ ...p, features: off })).features.timeline).toBe(false);
    expect(toggleFeature(off, "timeline", true)).toEqual(p.features);
  });
  it("writers start with writing enabled and without the atlas", () => {
    const p = prefsForIntent("writer");
    expect(p.theme).toBe("hearth");
    expect(p.mode).toBe("dark");
    expect(p.features.atlas).toBe(false);
    expect(p.features.write).toBe(true);
  });
  it("game masters get maps on without replacing the default theme", () => {
    const p = prefsForIntent("gm");
    expect(p.theme).toBe("hearth");
    expect(p.features.atlas).toBe(true);
  });
  it("legacy light/dark setting still loads and asks what you want to do", () => {
    const p = parsePrefs("light");
    expect(p.mode).toBe("light");
    expect(p.intent).toBeNull();
  });
  it("saved choices round-trip", () => {
    const p = prefsForIntent("scifi");
    expect(parsePrefs(JSON.stringify(p))).toEqual(p);
  });
});
