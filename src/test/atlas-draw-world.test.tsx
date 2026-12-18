import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import type { ButtonHTMLAttributes } from "react";
import { DrawWorld } from "@/components/ek/atlas/DrawWorld";
import type { Feature, MapRow, Layer } from "@/lib/ek/api";
import { readDrawing } from "@/lib/ek/atlas-drawing-store";
import { landDigest } from "@/lib/ek/atlas-drawing";
import { ATLAS_FINAL_GPT, ATLAS_FINAL_SEEDREAM_45, ATLAS_FINAL_TENCENT } from "@/lib/ek/atlas-final-artwork";
import { pointInPolygon } from "@/lib/ek/geometry";

const db = vi.hoisted(() => ({
  features: [] as Feature[],
  layers: [
    { id: "l", project_id: "p", category: "landmass", visible: true, locked: false },
  ] as Layer[],
  map: {
    id: "m",
    project_id: "p",
    name: "Paper",
    image_path: "p/maps/m/blank-v1.webp",
    scale: "world",
    width:3840,height:1920,
    updated_at: "start",
  } as MapRow,
  updated: "start",
  render: vi.fn(),
  apply: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/components/ek/SparkButton", () => ({
  SparkButton: ({ children, onClick, disabled }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/ek/ai/atlas-draw-render", () => ({ renderDrawLand: db.render }));
vi.mock("@/lib/ek/atlas-visual-storage", () => ({ saveVisualArtwork: db.apply }));
vi.mock("@/lib/ek/api", () => ({
  qk: { maps: () => ["maps"], features: () => ["features"] },
  featuresQuery: () => ({
    queryKey: ["features"],
    queryFn: async () => structuredClone(db.features),
  }),
  layersQuery: () => ({ queryKey: ["layers"], queryFn: async () => db.layers }),
  loreIndexQuery: () => ({ queryKey: ["lore"], queryFn: async () => [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage:{from:()=>({list:async()=>({data:[],error:null})})},
    from: (table: string) => {
      if (table === "maps")
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          single: async () => ({ data: { image_path: db.map.image_path, updated_at: db.updated } }),
        };
      if (table !== "map_features") throw Error("Unexpected table");
      return { insert: db.insert };
    },
  },
}));
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1012);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(512);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  db.features = [];
  db.updated = "start";
  db.render.mockResolvedValue("data:image/png;base64,AA==");
  db.apply.mockResolvedValue(undefined);
  db.insert.mockImplementation((rows: Feature[]) => ({
    select: async () => {
      db.features = rows.map((row) => ({ ...row, updated_at: "saved" }));
      return { data: db.features.map(({ id }) => ({ id })) };
    },
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup(draw = true) {
  const close = vi.fn(),
    borders = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = render(
    <QueryClientProvider client={client}>
      <DrawWorld
        map={db.map}
        layers={db.layers}
        features={db.features}
        lore={[]}
        selectedId={null}
        imageUrl="paper"
        onClose={close}
        onBorders={borders}
      />
    </QueryClientProvider>,
  );
  const canvas = ui.getByRole("application");
  canvas.setPointerCapture = vi.fn();
  const send = (name: string, x: number, y: number) =>
    fireEvent(
      canvas,
      Object.assign(
        new MouseEvent("pointer" + name, { bubbles: true, clientX: x + 6, clientY: y + 6 }),
        { pointerId: 1, pointerType: "touch" },
      ),
    );
  if (draw) {
    send("down", 100, 100);
    send("move", 500, 100);
    send("move", 500, 400);
    send("move", 100, 400);
    send("up", 100, 100);
    fireEvent.change(ui.getByLabelText("Continent name"), { target: { value: "Aster" } });
  }
  const click = (name: string) => {
    if (name === "Render terrain" && ui.getByRole("button", {name:"Render"}).getAttribute("aria-expanded")==="false")
      fireEvent.click(ui.getByRole("button", {name:"Render"}));
    if (name === "Divide land" && ui.getByRole("button", {name:"Lore & details"}).getAttribute("aria-expanded")==="false")
      fireEvent.click(ui.getByRole("button", {name:"Lore & details"}));
    return fireEvent.click(ui.getByRole("button", { name, exact:true }));
  };
  return { ...ui, click, close, borders, send };
}
it("saves a stamped island and extended land in one batch, then reopens with Land active", async () => {
  const ui = setup(false);
  const save = ui.getByRole("button", { name: "Save & close" });
  ui.send("down", 200, 250);
  expect(save).toBeDisabled();
  ui.send("up", 200, 250);
  expect(save).toBeEnabled();
  fireEvent.change(ui.getByLabelText("Continent name"), { target: { value: "Aster" } });
  ui.send("down", 200, 250);
  ui.send("move", 350, 250);
  ui.send("up", 500, 250);
  ui.send("down", 800, 150);
  ui.send("up", 800, 150);
  expect(db.insert).not.toHaveBeenCalled();
  fireEvent.click(save);
  await waitFor(() => expect(ui.close).toHaveBeenCalledOnce());
  expect(db.insert).toHaveBeenCalledOnce();
  expect(db.features).toHaveLength(2);
  const lands = db.features.map((f) => readDrawing(f)!);
  const mainland = lands.find((l) => l.name === "Aster")!;
  expect(pointInPolygon([0.2, 0.5], mainland.ring)).toBe(true);
  expect(pointInPolygon([0.45, 0.5], mainland.ring)).toBe(true);
  expect(lands.some((l) => pointInPolygon([0.8, 0.3], l.ring))).toBe(true);
  ui.unmount();
  const reopened = setup(false);
  expect(reopened.getByRole("button", { name: "Land" })).toHaveAttribute("aria-pressed", "true");
  reopened.click("Save & close");
  await waitFor(() => expect(reopened.close).toHaveBeenCalledOnce());
  expect(db.insert).toHaveBeenCalledOnce();
  expect(db.render).not.toHaveBeenCalled();
  expect(db.apply).not.toHaveBeenCalled();
});
it("persists the canvas ID and hands the same outline to Borders", async () => {
  const ui = setup();
  ui.click("Divide land");
  await waitFor(() => expect(ui.borders).toHaveBeenCalled());
  const land = readDrawing(db.features[0])!;
  expect(land.name).toBe("Aster");
  expect(pointInPolygon([0.3, 0.5], land.ring)).toBe(true);
  expect(ui.borders).toHaveBeenCalledWith(land.id);
  expect(db.render).not.toHaveBeenCalled();
});
it("saves a land brush loop once and waits for approval before applying a terrain revision", async () => {
  const ui = setup();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  const land = readDrawing(db.features[0])!;
  expect(db.render).toHaveBeenCalledWith(
    db.map,
    expect.objectContaining({ id: land.id }),
    "paper",
    [],
    "natural",
    expect.objectContaining({renderQuality:"balanced"}),
  );
  expect(db.apply).not.toHaveBeenCalled();
  ui.click("Apply terrain");
  await waitFor(() => expect(ui.close).toHaveBeenCalledOnce());
  expect(db.insert).toHaveBeenCalledOnce();
  expect(db.apply).toHaveBeenCalledWith(
    db.map,
    [],
    "data:image/png;base64,AA==",
    "terrain",
    [],
    [],
    { [land.id]: landDigest(land) },
  );
});
it("rejects changed artwork before saving or rendering", async () => {
  const ui = setup();
  db.updated = "stale";
  ui.click("Render terrain");
  expect(await ui.findByRole("alert")).toHaveTextContent("Map changed");
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.render).not.toHaveBeenCalled();
});
it("rejects changed outlines at approval and keeps the preview open", async () => {
  const ui = setup();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  db.features[0].updated_at = "newer";
  ui.click("Apply terrain");
  expect(await ui.findByRole("alert")).toHaveTextContent("Outlines changed");
  expect(db.apply).not.toHaveBeenCalled();
  expect(ui.close).not.toHaveBeenCalled();
  ui.click("Discard preview");
  expect(ui.getByLabelText("Continent name")).toHaveValue("Aster");
});

it("keeps render visible outside the compact lore panel without losing the drawing", () => {
  const ui = setup();
  const toggle = ui.getByRole("button", { name: "Lore & details" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  const renderButton = ui.getByRole("button", { name: "Render", exact:true });
  expect(renderButton.closest("#land-options")).toBeNull();
  expect(renderButton).toBeEnabled();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(ui.getByLabelText("Link continent lore")).toBeEnabled();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(ui.getByLabelText("Continent name")).toHaveValue("Aster");
  expect(db.render).not.toHaveBeenCalled();
});

it("lets the author opt into precise painting before starting a paid render", async () => {
  const ui = setup();
  ui.click("Render");
  const choice = ui.getByLabelText("Terrain interpretation");
  expect(choice).toHaveValue("natural");
  fireEvent.change(choice, { target: { value: "precise" } });
  expect(db.render).not.toHaveBeenCalled();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  expect(db.render).toHaveBeenCalledWith(db.map, expect.any(Object), "paper", [], "precise", expect.objectContaining({renderQuality:"balanced"}));
  expect(db.apply).not.toHaveBeenCalled();
});

it("keeps the model picker beside Render and only requests the chosen artist on explicit render", async () => {
  const ui = setup();
  ui.click("Render");
  const picker = ui.getByRole("combobox", { name: "Render model" });
  expect(picker.closest("#land-options")).toBeNull();
  expect(picker).toHaveValue(ATLAS_FINAL_GPT);
  fireEvent.change(picker, { target: { value: ATLAS_FINAL_TENCENT } });
  expect(picker).toHaveValue(ATLAS_FINAL_TENCENT);
  fireEvent.change(picker, { target: { value: ATLAS_FINAL_SEEDREAM_45 } });
  expect(db.render).not.toHaveBeenCalled();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  expect(db.render).toHaveBeenCalledWith(
    db.map, expect.any(Object), "paper", [], "natural",
    expect.objectContaining({ renderModel: ATLAS_FINAL_SEEDREAM_45 }),
  );
  ui.click("Discard preview");
  ui.click("Render");
  expect(ui.getByLabelText("Render model")).toHaveValue(ATLAS_FINAL_SEEDREAM_45);
  expect(db.render).toHaveBeenCalledOnce();
  expect(db.apply).not.toHaveBeenCalled();
});

it("keeps sandy masks scoped to public saved paint and rechecks them at approval", async () => {
  const create = setup();
  create.click("Save & close");
  await waitFor(() => expect(create.close).toHaveBeenCalledOnce());
  create.unmount();
  const sand = {
    id: "shore",
    kind: "line",
    layer_id: null,
    geometry: [[.1,.3],[.1,.7]],
    style: { atlas_world_mask: {version:1,type:"coastal-sand",mode:"brush",width:.08,strength:85,feather:30} },
    is_secret: false,
  } as unknown as Feature;
  db.features.push(
    sand,
    {...sand,id:"hidden",layer_id:"hidden"},
    {...sand,id:"secret",is_secret:true},
    {...sand,id:"private-link",lore_entry_id:"missing"},
    {...sand,id:"outside",geometry:[[.95,.5],[.95,.75]]},
  );
  const ui = setup(false);
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  const {shoreline} = db.render.mock.calls[0][5];
  expect(shoreline.masks.map((m:{id:string})=>m.id)).toEqual(["shore"]);
  expect(shoreline.coast.landmasses).toEqual([db.features[0].geometry]);

  sand.geometry = [[.15,.3],[.15,.7]];
  ui.click("Apply terrain");
  expect(await ui.findByRole("alert")).toHaveTextContent("Shoreline paint changed");
  expect(db.apply).not.toHaveBeenCalled();
});

it("saves a new continent alongside a pre-existing rendered world outline",async()=>{
  const priorPath=db.map.image_path;
  db.map.image_path="p/maps/m/v1.webp";
  const established={id:"existing",project_id:"p",map_id:"m",kind:"area",label:"Existing",layer_id:"l",style:{},geometry:[[.8,.15],[.96,.15],[.96,.35],[.8,.35]],is_secret:false} as unknown as Feature;
  db.features=[established];
  db.insert.mockImplementation((rows:Feature[])=>({select:async()=>{
    db.features.push(...rows.map(row=>({...row,updated_at:"saved"})));
    return {data:rows.map(({id})=>({id}))};
  }}));
  try{
    const ui=setup();
    ui.click("Save & close");
    await waitFor(()=>expect(ui.close).toHaveBeenCalledOnce());
    expect(db.features.find(f=>f.id==="existing")).toEqual(established);
    expect(db.features.filter(f=>readDrawing(f)!=null)).toHaveLength(1);
    expect(db.render).not.toHaveBeenCalled();
  }finally{db.map.image_path=priorPath;}
});

it("lets a GPT draft render continue while the terrain dialog is minimised",async()=>{
 let finish!:(value:string)=>void;
 db.render.mockImplementationOnce(()=>new Promise<string>(resolve=>{finish=resolve;}));
 const ui=setup();
 ui.click("Render");
 fireEvent.change(ui.getByLabelText("GPT render quality"),{target:{value:"draft"}});
 ui.click("Render terrain");
 await ui.findByRole("button",{name:"Minimise render"});
 expect(db.render).toHaveBeenCalledWith(db.map,expect.any(Object),"paper",[],"natural",expect.objectContaining({renderQuality:"draft"}));
 ui.click("Minimise render");
 expect(await ui.findByRole("button",{name:"Return to terrain render"})).toBeInTheDocument();
 finish("data:image/png;base64,AA==");
 await ui.findByText("Terrain ready for review");
 ui.click("Return to terrain render");
 expect(await ui.findByAltText("Proposed terrain for Aster")).toBeInTheDocument();
 expect(db.apply).not.toHaveBeenCalled();
});

it("starts with both sheets closed, preserves the drawing in focus mode, and confirms removal", () => {
  const ui = setup();
  expect(ui.getByRole("button", {name:"Render",exact:true})).toHaveAttribute("aria-expanded","false");
  expect(ui.getByRole("button", {name:"Lore & details"})).toHaveAttribute("aria-expanded","false");
  const canvas = ui.getByRole("application");
  ui.click("Full screen drawing");
  expect(ui.getByRole("application")).toBe(canvas);
  ui.click("Exit full screen drawing");
  expect(ui.getByLabelText("Continent name")).toHaveValue("Aster");
  vi.spyOn(window, "confirm").mockReturnValue(true);
  ui.click("Delete continent");
  expect(ui.queryByLabelText("Continent name")).toBeNull();
  ui.click("Undo");
  expect(ui.getByLabelText("Continent name")).toHaveValue("Aster");
  expect(db.render).not.toHaveBeenCalled();
});
