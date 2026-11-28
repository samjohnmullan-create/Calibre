import { beforeEach, describe, expect, it } from "vitest";
import { loadThemeFonts } from "@/lib/ek/theme";

describe("on-demand material fonts", () => {
  beforeEach(() => document.head.replaceChildren());
  it("the default theme adds no secondary font requests", () => {
    loadThemeFonts("hearth");
    expect(document.head.querySelectorAll("link").length).toBe(0);
  });
  it("loads only the chosen theme once and does not block paint", () => {
    loadThemeFonts("ink");
    loadThemeFonts("ink");
    const links = document.head.querySelectorAll("link");
    expect(links.length).toBe(1);
    const link = links.item(0);
    expect(link.href).toContain("Newsreader");
    expect(link.href).toContain("Plus+Jakarta+Sans");
    expect(link.href).not.toContain("Cinzel");
    expect(link.media).toBe("print");
    link.dispatchEvent(new Event("load"));
    expect(link.media).toBe("all");
  });
  it("can load another theme without redownloading the previous one", () => {
    loadThemeFonts("hoard");
    loadThemeFonts("sage");
    loadThemeFonts("hoard");
    expect(document.head.querySelectorAll("link").length).toBe(2);
    expect(document.getElementById("theme-fonts-sage")?.getAttribute("href")).toContain("Fraunces");
  });
});