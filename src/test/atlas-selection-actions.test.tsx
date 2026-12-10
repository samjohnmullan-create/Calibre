import {describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {AtlasSelectionActions} from "@/components/ek/atlas/AtlasSelectionActions";
describe("Atlas contextual map actions",()=>{
 it("routes each visible action to its existing editor callback",()=>{
  const onFocus=vi.fn(),onOpenChild=vi.fn(),onDetail=vi.fn(),onEditOutline=vi.fn();
  render(<AtlasSelectionActions {...{onFocus,onOpenChild,onDetail,onEditOutline}}/>);
  for(const label of ["Focus area","Open detail map","Generate detail map","Edit outline"])fireEvent.click(screen.getByRole("button",{name:label}));
  for(const f of [onFocus,onOpenChild,onDetail,onEditOutline])expect(f).toHaveBeenCalledTimes(1);
 });
 it("does not advertise unavailable edit or generation actions",()=>{
  render(<AtlasSelectionActions onFocus={()=>{}}/>);
  expect(screen.getByRole("button",{name:"Focus area"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Edit outline"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Generate detail map"})).toBeNull();
 });
});
