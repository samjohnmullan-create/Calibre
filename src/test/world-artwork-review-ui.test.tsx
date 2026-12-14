import {useState} from "react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {WorldArtworkReview} from "@/components/ek/ai/WorldArtworkReview";
import {makeWorldPlan} from "@/lib/ek/world-plan";
import type {ArtworkPlanReview} from "@/lib/ek/world-artwork-review";

const {inspect}=vi.hoisted(()=>({inspect:vi.fn()}));
vi.mock("@/lib/ek/ai/map-image-review",()=>({inspectMapImage:inspect}));

const plan=makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{},40000);
const matching:ArtworkPlanReview={landFraction:.36,centralLandFraction:1,cornerLandShare:0,seamMismatch:0,issues:[],warnings:[],reliableMask:true,landOverlap:1,plannedLandFraction:.36,lakeWaterShare:null};

beforeEach(()=>{inspect.mockReset();});
afterEach(cleanup);

describe("Atlas final artwork review",()=>{
 it("waits for alignment and a user review before continuing with geography",async()=>{
  let complete!:(result:{report:ArtworkPlanReview})=>void;
  inspect.mockImplementation(()=>new Promise(resolve=>{complete=resolve;}));
  const onAcceptPlan=vi.fn(),onAcceptArtwork=vi.fn(),onRecover=vi.fn();
  function Review(){const [reviewed,onReviewed]=useState(false);return <WorldArtworkReview src="map.png" plan={plan} globe reviewed={reviewed} onReviewed={onReviewed} busy={false} onAcceptPlan={onAcceptPlan} onAcceptArtwork={onAcceptArtwork} onRecover={onRecover}/>;}
  render(<Review/>);
  const next=screen.getByRole("button",{name:"Continue to map details"});
  expect(next).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  complete({report:matching});
  await waitFor(()=>expect(screen.getByRole("checkbox")).toBeEnabled());
  expect(next).toBeDisabled();
  expect(screen.getByText("Adjust artwork · optional").closest("details")).not.toHaveAttribute("open");
  expect(screen.getByText("Other options").closest("details")).not.toHaveAttribute("open");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(next).toBeEnabled();
  fireEvent.click(next);
  expect(onAcceptPlan).toHaveBeenCalledTimes(1);
  expect(onAcceptArtwork).not.toHaveBeenCalled();
  expect(onRecover).not.toHaveBeenCalled();
 });

 it("keeps mismatched artwork blocked and shows the free recovery action",async()=>{
  inspect.mockResolvedValue({report:{...matching,landOverlap:.15}});
  const onRecover=vi.fn(),onAcceptPlan=vi.fn(),onAcceptArtwork=vi.fn();
  render(<WorldArtworkReview src="mismatch.png" plan={plan} globe reviewed onReviewed={vi.fn()} busy={false} strictGeography onAcceptPlan={onAcceptPlan} onAcceptArtwork={onAcceptArtwork} onRecover={onRecover} onTraceArtwork={vi.fn()}/>);
  await screen.findByRole("alert");
  expect(screen.getByRole("button",{name:"Continue to map details"})).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getByText("Fix artwork alignment").closest("details")).toHaveAttribute("open");
  fireEvent.click(screen.getByRole("button",{name:"Use geography-locked map · free"}));
  expect(onRecover).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Trace artwork as geography · free")).toBeNull();
  fireEvent.click(screen.getByText("Other options"));
  expect(screen.getByRole("button",{name:"Continue with artwork only"})).toBeDisabled();
  expect(onAcceptPlan).not.toHaveBeenCalled();
  expect(onAcceptArtwork).not.toHaveBeenCalled();
 });

 it("requires a trace to be resolved before either import path can continue",async()=>{
  inspect.mockResolvedValue({report:matching});
  const onAcceptPlan=vi.fn(),onAcceptArtwork=vi.fn(),onCancelTrace=vi.fn();
  const props={src:"trace.png",plan,globe:true,reviewed:true,onReviewed:vi.fn(),busy:false,onAcceptPlan,onAcceptArtwork,onCancelTrace};
  const {rerender}=render(<WorldArtworkReview {...props} traceCandidate={plan.landmasses}/>);
  await waitFor(()=>expect(screen.queryByText("Checking land and water alignment…")).toBeNull());
  expect(screen.getByRole("button",{name:"Continue to map details"})).toBeDisabled();
  fireEvent.click(screen.getByText("Other options"));
  expect(screen.getByRole("button",{name:"Continue with artwork only"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Cancel trace"}));
  expect(onCancelTrace).toHaveBeenCalledTimes(1);
  rerender(<WorldArtworkReview {...props}/>);
  expect(screen.getByRole("button",{name:"Continue to map details"})).toBeEnabled();
  expect(onAcceptPlan).not.toHaveBeenCalled();
  expect(onAcceptArtwork).not.toHaveBeenCalled();
 });

 it("allows retrying a failed check without weakening the approval gate",async()=>{
  inspect.mockRejectedValueOnce(Error("Unavailable")).mockResolvedValueOnce({report:matching});
  render(<WorldArtworkReview src="retry.png" plan={plan} globe reviewed onReviewed={vi.fn()} busy={false} onAcceptPlan={vi.fn()} onAcceptArtwork={vi.fn()} onRecover={vi.fn()}/>);
  const retry=await screen.findByRole("button",{name:"Retry artwork check"});
  expect(screen.getByRole("button",{name:"Continue to map details"})).toBeDisabled();
  expect(screen.getByText("Fix artwork alignment").closest("details")).toHaveAttribute("open");
  fireEvent.click(retry);
  await waitFor(()=>expect(screen.getByRole("button",{name:"Continue to map details"})).toBeEnabled());
  expect(inspect).toHaveBeenCalledTimes(2);
 });
});
