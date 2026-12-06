import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TokenCreator } from "@/components/ek/TokenCreator";

const { download, upload, generate } = vi.hoisted(() => ({
  download: vi.fn(async () => ({ data: new Blob(["saved"], { type: "image/png" }), error: null })),
  upload: vi.fn(async () => ({ error: null })),
  generate: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ download, upload }) } },
}));
vi.mock("@/lib/ek/api", () => ({
  useMyRole: () => ({ data: "editor" }),
  useSignedUrl: (path?: string) => ({ data: path ? "https://example.com/preview.png" : undefined }),
}));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ useStyles: () => ({}) }));
vi.mock("@/lib/ek/ai/stream-image", () => ({ streamImage: generate }));
vi.mock("@/lib/ek/lore-gallery", () => ({
  useLoreGallery: () => ({ data: [
    { storage_path: "world/gallery/entry/owl.png", caption: "Owl drawing" },
    { storage_path: "another-world/gallery/entry/inaccessible.png", caption: "Other world" },
  ] }),
}));
vi.mock("@/components/ek/ArtworkReferences", () => ({ ArtworkReferences: () => null }));
vi.mock("@/components/ek/SparkButton", () => ({ SparkButton: () => <button>Generate with Spark</button> }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("previews saved artwork from this lore entry and assigns it only when approved", async () => {
  vi.stubGlobal("Image", class {
    src = "";
    naturalWidth = 64;
    naturalHeight = 48;
    async decode() {}
  });
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL() { return "data:image/webp;base64,UklGRg=="; }
    static override revokeObjectURL() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
  }) as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["token"], { type: "image/webp" }));
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["token"], { type: "image/webp" }))));
  const commit = vi.fn(async () => {});
  render(<TokenCreator projectId="world" entryId="entry" name="Owl" type="fauna"
    coverPath="world/covers/owl.png" properties={[{ key: "Habitat", value: "Forest" }]} onCommit={commit} />);

  fireEvent.click(screen.getByRole("button", { name: "Create token" }));
  const saved = screen.getByRole("tab", { name: "Saved art" });
  fireEvent.mouseDown(saved, { button: 0, ctrlKey: false });
  expect(screen.queryByRole("button", { name: /Other world/ })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Use Owl drawing as token" }));
  const preview=await screen.findByRole("img", { name: "Token preview" });
  expect(preview).toBeVisible();
  expect(preview.closest("[data-token-circle]")?.className).toContain("rounded-full");
  expect(download).toHaveBeenCalledWith("world/gallery/entry/owl.png");
  expect(commit).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Assign to Owl" }));
  await vi.waitFor(() => expect(commit).toHaveBeenCalledWith([
    { key: "Habitat", value: "Forest" },
    { key: "Token image", value: expect.stringMatching(/^world\/tokens\/entry\/.*\.webp$/) },
  ]));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(generate).not.toHaveBeenCalled();
});
