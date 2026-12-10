import {describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {AtlasWorkspaceDock,workspaceFor} from "@/components/ek/atlas/AtlasWorkspaceDock";
const base={group:"route" as const,expanded:true,canEdit:true,onCategory:vi.fn(),onCollapse:vi.fn(),onAction:vi.fn()};
describe("Atlas unified workspace",()=>{
 it("groups road and border tools into one editing workspace",()=>{
  render(<AtlasWorkspaceDock {...base}><button data-map-action>Draw road</button></AtlasWorkspaceDock>);
  expect(screen.getAllByRole("navigation",{name:"Atlas workspaces"})).toHaveLength(1);
  expect(screen.getByRole("button",{name:"Edit"}).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("region",{name:"Edit tools"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Roads"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Draw road"}));expect(base.onAction).toHaveBeenCalled();
  expect(workspaceFor("route")).toBe("territory");
 });
 it("keeps read-only exploration available without editing actions",()=>{render(<AtlasWorkspaceDock {...base} group="select" canEdit={false}>Read</AtlasWorkspaceDock>);expect(screen.getByRole("button",{name:"Explore"})).toBeTruthy();expect(screen.getByRole("button",{name:"World"})).toBeTruthy();expect(screen.queryByRole("button",{name:"Spark"})).toBeNull();});
 it("prevents tool switching during a draft, but leaves its workspace accessible",()=>{render(<AtlasWorkspaceDock {...base} group="terrain" locked>Draft</AtlasWorkspaceDock>);expect((screen.getByRole("button",{name:"Explore"}) as HTMLButtonElement).disabled).toBe(true);expect((screen.getByRole("button",{name:"World"}) as HTMLButtonElement).disabled).toBe(false);fireEvent.click(screen.getByRole("button",{name:"Close tool drawer"}));expect(base.onCollapse).toHaveBeenCalled();});
});
