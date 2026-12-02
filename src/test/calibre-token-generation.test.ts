// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { generateOpenRouterArtwork } from "@/lib/ek/ai/openrouter-artwork.server";
import { TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";

afterEach(() => vi.unstubAllGlobals());

it("rejects opaque token images and requests a single transparent OpenRouter result", async () => {
  function png(colourType: number) {
    const bytes = Buffer.alloc(33);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
    bytes.writeUInt32BE(13, 8);
    bytes.write("IHDR", 12);
    bytes[25] = colourType;
    return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
  }
  const fetcher = vi.fn().mockResolvedValueOnce(png(2)).mockResolvedValueOnce(png(6));
  vi.stubGlobal("fetch", fetcher);
  const generate = () => generateOpenRouterArtwork("key", "Illustrated map stamp", "1024x1024", true, [], undefined,
    undefined, { legacyModel: "openai/gpt-image-2.6-flare", requirePngAlpha: true });
  await expect(generate()).rejects.toThrow("without transparency");
  expect(fetcher).toHaveBeenCalledTimes(1);
  const response = await generate();
  expect(response.headers.get("X-Image-Replay")).toBe("disabled");
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({
    model: "openai/gpt-image-2.6-flare", aspect_ratio: "1:1", background: "transparent", stream: false, n: 1,
  });
});

it("keeps Tencent queue output in its native format with the selected settings", async () => {
  const jpeg = Uint8Array.of(255, 216, 255, 0);
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: Buffer.from(jpeg).toString("base64") }] }));
  vi.stubGlobal("fetch", fetcher);
  const result = await generateOpenRouterArtwork("key", "Fictional archivist", "1024x1536", false,
    [{ path: "world/gallery/ref.png", label: "Reference", image: new Blob(["ref"], { type: "image/png" }) }],
    undefined, TENCENT_IMAGE_MODEL, { binary: true, cloudResolution: "2K", tencent: { aspectRatio: "3:4" } });
  expect(result.headers.get("Content-Type")).toBe("image/jpeg");
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(jpeg);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
    model: TENCENT_IMAGE_MODEL, aspect_ratio: "3:4", resolution: "2K", input_references: [{ type: "image_url" }],
  });
});
