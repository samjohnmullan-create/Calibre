import { describe, expect, it } from "vitest";
import { render, toPlainText } from "@react-email/render";

describe("email parser dependency compatibility", () => {
  it("renders email HTML and decodes entities in the plain-text alternative", async () => {
    const html = await render(<html><body><p>Forge &amp; Ink costs &lt; $10</p></body></html>);
    expect(toPlainText(html)).toBe("Forge & Ink costs < $10");
  });
  it("renders the plain-text alternative used when sending templates", async () => {
    const text = await render(<html><body><p>Forge &amp; Ink</p></body></html>, { plainText: true });
    expect(text).toBe("Forge & Ink");
  });
});