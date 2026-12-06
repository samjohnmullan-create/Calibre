// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanSpeciesDraft, draftSpeciesProperties, SPECIES_DRAFT_MODELS, speciesDraftInput, type SpeciesDraft } from "@/lib/ek/species-draft";
import { generateSpeciesDraft } from "@/lib/ek/ai/species-draft.server";
import { readRaces, raceResolvedProperties, setRace } from "@/lib/ek/species-races";
import {inheritedSpeciesFacts} from "@/lib/ek/visual-lore";
import { readSpeciesRules } from "@/lib/ek/species-questionnaire";

afterEach(() => vi.unstubAllGlobals());

const example: SpeciesDraft = {
  name: "Tideglass Folk",
  summary: "Cliff-dwelling people trace storms by watching the colour of the surf.",
  bodyForm: "Humanoid",
  lore: ["They raise lighthouses of fired glass.", "The inland villages leave bowls of salt at the door."],
  traits: [
    { key: "body plan", value: "Humanoid" },
    { key: "Arm count", value: "2" },
    { key: "Eyes", value: "Blue" },
    { key: "Wings", value: "None" },
    { key: "Wing placement", value: "Back" },
    { key: "_species_races", value: "unsafe metadata" },
  ],
  variations: [{ key: "Eyes", choices: ["Blue", "Green"], defaultValue: "Blue" }],
  groups: [{
    name: "Salt Cliff", kind: "subspecies", description: "They study tides from high on the cliffs.",
    traits: [
      { key: "Eyes", value: "Green" },
      { key: "Arm count", value: "6" },
      { key: "Hair", value: "Orange" },
      { key: "Wing placement", value: "Forelimbs" },
    ],
  }],
  assumptions: ["The cliffs are made from volcanic glass."],
};

describe("OpenRouter species drafts", () => {
  it("accepts short and long briefs, restricts model IDs, and bounds group count", () => {
    const input = { projectId: "ccf3491a-6097-4fb2-afe5-e0436c75f91d", groupCount: 3, model: SPECIES_DRAFT_MODELS[0].id };
    expect(speciesDraftInput.safeParse({ ...input, brief: "Cliff people" }).success).toBe(true);
    expect(speciesDraftInput.safeParse({ ...input, brief: "a".repeat(30000) }).success).toBe(true);
    expect(speciesDraftInput.safeParse({ ...input, brief: "a".repeat(30001) }).success).toBe(false);
    expect(speciesDraftInput.safeParse({ ...input, brief: "Cliff people", model: "unlisted/model" }).success).toBe(false);
    expect(speciesDraftInput.safeParse({ ...input, brief: "Cliff people", groupCount: 7 }).success).toBe(false);
  });

  it("saves canonical traits, variation rules and eligible group differences", () => {
    const draft = cleanSpeciesDraft(example, 1);
    const stored = draftSpeciesProperties(draft, () => "stable-group-id");
    const [group] = readRaces(stored);
    expect(group).toMatchObject({ id: "stable-group-id", kind: "subspecies" });
    expect(group.properties).toContainEqual({ key: "Eyes", value: "Green" });
    expect(readSpeciesRules(group.properties).Eyes).toEqual({mode:"choice",options:["Blue","Green"]});
    expect(raceResolvedProperties(stored, setRace([], group))).toContainEqual({ key: "Eyes", value: "Green" });
    expect(inheritedSpeciesFacts(setRace([],group),{name:"Tideglass",properties:stored}).some(p=>p.key==="Eyes")).toBe(false);
    expect(readSpeciesRules(stored).Eyes).toMatchObject({ options: ["Blue", "Green"], defaultValue: "Blue" });
    expect(draft.traits.some(fact => fact.key === "_species_races")).toBe(false);
    expect(draft.warnings.join(" ")).toContain("omitted differences");
    expect(cleanSpeciesDraft(example, 0).groups).toEqual([]);
  });

  it.each(SPECIES_DRAFT_MODELS)("uses identical structured requests through $id", async ({ id }) => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(example) } }] })));
    vi.stubGlobal("fetch", fetcher);
    const draft = await generateSpeciesDraft("mock", id, "The same brief for all four models.", 1);
    expect(draft.name).toBe("Tideglass Folk");
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request.model).toBe(id);
    expect(request.provider.require_parameters).toBe(true);
    expect(request.response_format.json_schema.strict).toBe(true);
    expect(JSON.parse(request.messages[1].content).brief).toBe("The same brief for all four models.");
  });

  it("reports a provider refusal without returning a draft", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ finish_reason: "content_filter" }] }))));
    await expect(generateSpeciesDraft("mock", SPECIES_DRAFT_MODELS[0].id, "Cliff people", 1)).rejects.toThrow("declined");
  });
});

// OpenRouter can report a routing mismatch before running the model.
it("tries JSON mode after a confirmed pre-inference schema-routing rejection", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { message: "No endpoints found that support the requested parameters" } }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "```json\n" + JSON.stringify(example) + "\n```" } }] }));
  vi.stubGlobal("fetch", fetcher);
  const draft = await generateSpeciesDraft("mock", SPECIES_DRAFT_MODELS[0].id, "Cliff people", 1);
  expect(draft.name).toBe(example.name);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).response_format).toEqual({ type: "json_object" });
});

it("reports a provider authentication failure without making a second request", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ error: { message: "Provider detail" } }, { status: 401 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(generateSpeciesDraft("mock", SPECIES_DRAFT_MODELS[0].id, "Cliff people", 1)).rejects.toThrow("API key");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("gives DeepSeek room for the draft and accepts complete JSON at the output limit", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({
    choices: [{ finish_reason: "length", message: { content: JSON.stringify(example) } }],
  }));
  vi.stubGlobal("fetch", fetcher);
  const brief = "Full species with one subspecies.";
  const draft = await generateSpeciesDraft("mock", "deepseek/deepseek-v4.1-flash", brief, 1);
  expect(draft.groups).toHaveLength(1);
  const payload = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(payload).toMatchObject({ max_tokens: 20000, reasoning: { enabled: false } });
  expect(JSON.parse(payload.messages[1].content)).toMatchObject({ brief, groupCount: 1 });
});

it("reports a genuinely truncated response without saving or retrying it", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({
    choices: [{ finish_reason: "length", message: { content: '{"name": "Unfinished' } }],
  }));
  vi.stubGlobal("fetch", fetcher);
  await expect(generateSpeciesDraft("mock", "deepseek/deepseek-v4.1-flash", "Cliff people", 3)).rejects.toThrow("cut off its draft");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("treats new species appearance as population variation while preserving explicit universal defaults",()=>{const d=cleanSpeciesDraft({...example,traits:[...example.traits,{key:"Skin tone",value:"Fair"},{key:"Hair",value:"Black, Brown"}],variations:[{key:"Eyes",choices:["Blue"],defaultValue:"Blue"}]},0);const p=draftSpeciesProperties(d,()=>"id");expect(readSpeciesRules(p)["Skin tone"]).toEqual({mode:"choice",options:[]});expect(readSpeciesRules(p).Hair).toEqual({mode:"choice",options:["Black","Brown"]});expect(readSpeciesRules(p).Eyes).toEqual({mode:"choice",options:["Blue"],defaultValue:"Blue"});});
