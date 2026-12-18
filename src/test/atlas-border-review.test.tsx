import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Feature, Layer, LoreEntry, MapRow } from "@/lib/ek/api";
import { polygonArea } from "@/lib/ek/landmass";
import { pointInPolygon } from "@/lib/ek/geometry";
import { BorderPlanner } from "@/components/ek/atlas/BorderPlanner";
const backend = vi.hoisted(() => ({ insert: vi.fn(), error: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: backend.insert }) },
}));
vi.mock("sonner", () => ({ toast: { error: backend.error, success: vi.fn() } }));
vi.mock("@/lib/ek/api", () => ({
  featuresQuery: (id?:string) => ({ queryKey: ["features",id] }),
  mapsQuery: () => ({ queryKey: ["maps"] }),
  layersQuery: () => ({ queryKey: ["layers"] }),
  relationshipsQuery: () => ({ queryKey: ["rels"] }),
  loreIndexQuery: () => ({ queryKey: ["lore"] }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function open(changed = false, country = false) {
  const map = {
    id: "map",
    project_id: "project",
    scale: "world",
    width: 1600,
    height: 900,
  } as MapRow;
  const layers = [
    { id: "coast", category: "landmass", visible: true },
    { id: "borders", category: "political", visible: true },
  ] as Layer[];
  const area = {
    id: "main",
    style: {},
    map_id: "map",
    geometry: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    kind: "area",
    layer_id: country ? "borders" : "coast",
    valid_from: null,
    valid_to: null,
  } as Feature;
  const client = new QueryClient();
  vi.spyOn(client, "fetchQuery").mockImplementation(async (opts) => {
    if (opts.queryKey[0] === "features")
      return [{ ...area, updated_at: changed ? "new" : area.updated_at }];
    if (opts.queryKey[0] === "layers") return layers;
    return [];
  });
  backend.insert.mockImplementation((rows) => ({
    select: async () => ({ data: rows, error: null }),
  }));
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <BorderPlanner
        open
        onOpenChange={vi.fn()}
        map={map}
        features={[area]}
        visible={[area]}
        lore={[]}
        relationships={[]}
        layers={layers}
        selectedId={area.id}
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  );
  return onSaved;
}
it("previews before a single batch save without changing the parent", async () => {
  const onSaved = open();
  fireEvent.change(screen.getByLabelText("Countries in total"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Country 1 name"), { target: { value: "Coastland" } });
  expect(backend.insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save 2 new countries" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(backend.insert).toHaveBeenCalledOnce();
  const rows = backend.insert.mock.calls[0][0];
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    label: "Coastland",
    layer_id: "borders",
    style: { atlas_border: "country", atlas_parent: "main" },
  });
});
it("blocks a stale state preview after its country changes", async () => {
  open(true, true);
  fireEvent.click(screen.getByRole("button", { name: "Save 3 new states" }));
  await waitFor(() => expect(backend.error).toHaveBeenCalledOnce());
  expect(backend.insert).not.toHaveBeenCalled();
});

function borderMap() {
  const svg = screen.getByLabelText("Border map") as unknown as SVGSVGElement;
  svg.getBoundingClientRect = () => new DOMRect(0, 0, 1600, 900);
  svg.setPointerCapture = vi.fn();
  const identity = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse() {
      return this;
    },
  };
  Object.defineProperty(svg, "getScreenCTM", { value: () => identity });
  vi.stubGlobal(
    "DOMPoint",
    class {
      constructor(
        public x: number,
        public y: number,
      ) {}
      matrixTransform() {
        return this;
      }
    },
  );
  function send(target: Element, event: string, x: number, y: number) {
    fireEvent(
      target,
      Object.assign(new MouseEvent("pointer" + event, { bubbles: true, clientX: x, clientY: y }), {
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
      }),
    );
  }
  const tap = (x: number, y: number) => {
    send(svg, "down", x, y);
    send(svg, "up", x, y);
  };
  const vertical = () => {
    button("Draw line");
    send(svg, "down", 800, 3);
    send(svg, "move", 800, 200);
    send(svg, "move", 800, 530);
    send(svg, "up", 800, 897);
  };
  return { svg, send, tap, vertical };
}

function button(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function undivided() {
  const saved = open();
  button("Start undivided");
  const total = screen.getByLabelText("Countries in total");
  expect(total).toHaveValue(1);
  expect(backend.insert).not.toHaveBeenCalled();
  return { ...borderMap(), saved, total };
}

it("divides an unlinked landmass straight into states and edits a line before saving", async () => {
  const saved = open();
  fireEvent.click(screen.getByRole("button", { name: "States" }));
  fireEvent.change(screen.getByLabelText("States in total"), { target: { value: "2" } });
  const line = screen.getByLabelText("Border 1");
  const { svg, send } = borderMap();
  const before = line.getAttribute("points");
  send(line, "down", 750, 300);
  send(svg, "move", 800, 300);
  send(svg, "up", 800, 300);
  expect(line.getAttribute("points")).not.toEqual(before);
  fireEvent.click(screen.getByRole("button", { name: "Reset borders" }));
  expect(line.getAttribute("points")).toEqual(before);
  fireEvent.click(screen.getByRole("button", { name: "Shape" }));
  const handle = screen.getByLabelText("Border point 6");
  send(handle, "down", 750, 300);
  send(svg, "move", 700, 300);
  send(svg, "up", 700, 300);
  expect(line.getAttribute("points")).not.toEqual(before);
  expect(backend.insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save 2 new states" }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(backend.insert.mock.calls[0][0][0].style.atlas_border).toBe("state");
});

it("draws an editable divider then taps a T junction, retaining the untouched side and its name", async () => {
  const { svg, send, tap, vertical, total, saved } = undivided();
  vertical();
  expect(total).toHaveValue(2);
  const line = screen.getByLabelText("Border 1");
  const original = line.getAttribute("points");
  send(line, "down", 800, 300);
  send(svg, "move", 760, 300);
  send(svg, "up", 760, 300);
  const shifted = screen.getByLabelText("Border 1").getAttribute("points");
  expect(shifted).not.toEqual(original);
  // Split the first proposal. Inserting instead of appending the new half
  // would silently transfer the second proposal's name to the wrong side.
  const second = Array.from(svg.querySelectorAll("text")).find((t) => t.textContent === "2")!;
  const untouchedEast = Number(second.getAttribute("x")) > 760;
  fireEvent.change(screen.getByLabelText("Country 2 name"), { target: { value: "Highbank" } });
  const mid = untouchedEast ? 360 : 1180;
  button("Tap points");
  tap(untouchedEast ? 3 : 1597, 450);
  tap(mid, 330);
  button("Undo point");
  tap(mid, 450);
  expect(total).toHaveValue(2);
  tap(untouchedEast ? 758 : 762, 450);
  expect(total).toHaveValue(3);
  expect(screen.getByLabelText("Border 1").getAttribute("points")).toEqual(shifted);
  expect(screen.getByLabelText("Border 2")).toBeInTheDocument();
  expect(screen.getByLabelText("Country 2 name")).toHaveValue("Highbank");
  expect(backend.insert).not.toHaveBeenCalled();
  button("Save 3 new countries");
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(backend.insert).toHaveBeenCalledOnce();
  const rows = backend.insert.mock.calls[0][0] as Feature[];
  expect(rows).toHaveLength(3);
  const untouched = rows[1];
  expect(untouched.label).toBe("Highbank");
  expect(pointInPolygon([untouchedEast ? 0.8 : 0.2, 0.5], untouched.geometry)).toBe(true);
  const area = untouchedEast ? 1 - 760 / 1600 : 760 / 1600;
  expect(polygonArea(untouched.geometry)).toBeCloseTo(area, 5);
  // Undoing a waypoint removed the bend, leaving two equal halves.
  for (const row of rows.filter((r) => r !== untouched))
    expect(polygonArea(row.geometry)).toBeCloseTo((1 - area) / 2, 4);
});

it("allows a two-tap border with no interior dots, undo and reset", () => {
  const { tap, vertical, total } = undivided();
  button("Tap points");
  tap(4, 450);
  tap(1598, 450);
  expect(total).toHaveValue(2);
  expect(screen.getByLabelText("Border 1")).toBeInTheDocument();
  button("Undo edit");
  expect(total).toHaveValue(1);
  expect(screen.queryByLabelText("Border 1")).not.toBeInTheDocument();
  vertical();
  button("Reset borders");
  expect(total).toHaveValue(1);
  expect(screen.queryByLabelText("Border 1")).not.toBeInTheDocument();
  expect(backend.insert).not.toHaveBeenCalled();
});

it("rejects a first tap in the interior and cancels an incomplete tap path without changing the proposals", () => {
  const { tap, total, vertical } = undivided();
  vertical();
  const first = screen.getByLabelText("Border 1").getAttribute("points");
  fireEvent.change(screen.getByLabelText("Country 1 name"), { target: { value: "Northgate" } });
  button("Tap points");
  tap(350, 300);
  tap(400, 600);
  tap(2, 350);
  expect(total).toHaveValue(2);
  tap(350, 450);
  expect(screen.getByRole("button", { name: "Save 2 new countries" })).toBeDisabled();
  button("Cancel");
  expect(total).toHaveValue(2);
  expect(screen.getByLabelText("Border 1").getAttribute("points")).toEqual(first);
  expect(screen.getByLabelText("Country 1 name")).toHaveValue("Northgate");
  expect(screen.getByRole("button", { name: "Save 2 new countries" })).toBeEnabled();
  expect(backend.insert).not.toHaveBeenCalled();
});

it("cancels an interrupted freehand drag", () => {
  const { svg, send, total } = undivided();
  button("Draw line");
  send(svg, "down", 400, 2);
  send(svg, "move", 400, 550);
  send(svg, "cancel", 400, 760);
  send(svg, "up", 400, 898);
  expect(total).toHaveValue(1);
  expect(backend.insert).not.toHaveBeenCalled();
});

it("rejects a line that ends far from a border", () => {
  const { svg, send, total } = undivided();
  button("Draw line");
  send(svg, "down", 800, 2);
  send(svg, "move", 800, 260);
  send(svg, "up", 800, 460);
  expect(total).toHaveValue(1);
  expect(backend.insert).not.toHaveBeenCalled();
});

it("applies a continuous line across two adjacent proposals as one undoable edit", () => {
  const { svg, send, vertical, total } = undivided();
  vertical();
  expect(total).toHaveValue(2);
  const first = screen.getByLabelText("Border 1").getAttribute("points");
  button("Draw line");
  send(svg, "down", 2, 420);
  send(svg, "move", 400, 420);
  send(svg, "move", 1150, 420);
  send(svg, "up", 1598, 420);
  expect(total).toHaveValue(4);
  expect(screen.getByRole("button", { name: "Save 4 new countries" })).toBeEnabled();
  button("Undo edit");
  expect(total).toHaveValue(2);
  expect(screen.getByLabelText("Border 1").getAttribute("points")).toEqual(first);
  expect(screen.queryByLabelText("Border 2")).not.toBeInTheDocument();
  expect(backend.insert).not.toHaveBeenCalled();
});


it.each([
  ["province","state","Linus","Regions in total","Region 1 name","Save 2 new regions","region"],
  ["region","region","North Linus","Areas in total","Area 1 name","Save 2 new areas","area"],
] as const)("divides the saved %s outline into independently renderable children",async(scale,level,name,countLabel,nameLabel,saveLabel,childLevel)=>{
  const map={id:"map",project_id:"project",name,scale,width:2048,height:3072,lore_entry_id:null} as MapRow;
  const layers=[{id:"borders",category:"political",visible:true,locked:false}] as Layer[];
  const own={id:"own",label:name,map_id:map.id,layer_id:"borders",kind:"area",geometry:[[.1,.1],[.7,.1],[.7,.9],[.1,.9]],style:{atlas_border:level},valid_from:null,valid_to:null,sort:1} as Feature;
  const other={...own,id:"other",label:"Neighbour",geometry:[[.72,.1],[.99,.1],[.99,.9],[.72,.9]]} as Feature;
  const features=[other,own],client=new QueryClient();
  vi.spyOn(client,"fetchQuery").mockImplementation(async opts=>opts.queryKey[0]==="features"?features:opts.queryKey[0]==="layers"?layers:[]);
  backend.insert.mockImplementation(rows=>({select:async()=>({data:rows,error:null})}));
  const onSaved=vi.fn();
  render(<QueryClientProvider client={client}><BorderPlanner open onOpenChange={vi.fn()} map={map} features={features} visible={features} lore={[]} relationships={[]} layers={layers} selectedId={null} onSaved={onSaved}/></QueryClientProvider>);
  expect(screen.getByText(name,{exact:true})).toBeInTheDocument();
  expect(screen.queryByRole("option",{name:/Neighbour/})).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(countLabel),{target:{value:"2"}});
  fireEvent.change(screen.getByLabelText(nameLabel),{target:{value:"First division"}});
  expect(backend.insert).not.toHaveBeenCalled();
  button(saveLabel);
  await waitFor(()=>expect(onSaved).toHaveBeenCalledOnce());
  const rows=backend.insert.mock.calls[0][0] as Feature[];
  expect(rows).toHaveLength(2);
  expect(rows[0].label).toBe("First division");
  expect(rows.every(f=>f.style.atlas_parent===own.id&&f.style.atlas_border===childLevel)).toBe(true);
  expect(rows.flatMap(f=>f.geometry).every(([x,y])=>x>=.1-1e-9&&x<=.7+1e-9&&y>=.1-1e-9&&y<=.9+1e-9)).toBe(true);
  expect(rows.reduce((n,f)=>n+polygonArea(f.geometry),0)).toBeCloseTo(polygonArea(own.geometry),9);
});


it("recovers the registered outline of a linked state instead of dividing the padded crop",async()=>{
  const source={id:"source",project_id:"project",scale:"continent",realm_id:"realm",name:"Listing Isle"} as MapRow;
  const state={id:"map",project_id:"project",realm_id:"realm",parent_map_id:source.id,scale:"province",name:"Linus",width:2048,height:3072,lore_entry_id:"linus",calibration_status:"calibrated",transform:[.5,0,.2,0,.5,.2]} as MapRow;
  const layers=[{id:"borders",category:"political",visible:true,locked:false}] as Layer[];
  const lore=[{id:"linus",name:"Linus",type:"region",realm_id:"realm",properties:[]}] as unknown as LoreEntry[];
  const boundary={id:"outline",project_id:"project",map_id:source.id,layer_id:"borders",lore_entry_id:"linus",kind:"area",style:{atlas_border:"state"},valid_from:null,valid_to:null,geometry:[[.25,.25],[.6,.25],[.6,.6],[.25,.6]]} as Feature;
  const client=new QueryClient();
  vi.spyOn(client,"fetchQuery").mockImplementation(async opts=>{
    if(opts.queryKey[0]==="features")return opts.queryKey[1]===source.id?[boundary]:[];
    if(opts.queryKey[0]==="maps")return [source,state];
    if(opts.queryKey[0]==="layers")return layers;
    if(opts.queryKey[0]==="lore")return lore;
    return [];
  });
  backend.insert.mockImplementation(rows=>({select:async()=>({data:rows,error:null})}));
  const onSaved=vi.fn();
  render(<QueryClientProvider client={client}><BorderPlanner open onOpenChange={vi.fn()} map={state} parentMap={source} parentFeatures={[boundary]} features={[]} visible={[]} lore={lore} relationships={[]} layers={layers} selectedId={null} onSaved={onSaved}/></QueryClientProvider>);
  expect(screen.getByText(/Using the registered outline/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Regions in total"),{target:{value:"2"}});
  button("Save 2 new regions");
  await waitFor(()=>expect(onSaved).toHaveBeenCalledOnce());
  const rows=backend.insert.mock.calls[0][0] as Feature[];
  expect(rows.every(f=>f.map_id===state.id&&f.style.atlas_border==="region"&&!f.style.atlas_parent)).toBe(true);
  expect(rows.flatMap(f=>f.geometry).every(([x,y])=>x>=.1-1e-9&&x<=.8+1e-9&&y>=.1-1e-9&&y<=.8+1e-9)).toBe(true);
  expect(rows.reduce((n,f)=>n+polygonArea(f.geometry),0)).toBeCloseTo(.49,9);
});
