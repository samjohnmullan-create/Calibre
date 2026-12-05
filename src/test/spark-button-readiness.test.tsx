import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {SparkButton} from "@/components/ek/SparkButton";
const mock=vi.hoisted(()=>({mode:{ready:true,saving:false,error:false,retry:vi.fn()},price:{data:[{action:"write",coins:5}],isPending:false,isError:false,refetch:vi.fn()},setMode:vi.fn(),unlimited:false}));
vi.mock("@/lib/ek/prefs",()=>({useSparkMode:()=>["lite",mock.setMode,mock.mode]}));
vi.mock("@/lib/ek/beta",()=>({pricesQuery:{},useCoinAccess:()=>({data:mock.unlimited})}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>mock.price}));
beforeEach(()=>{vi.clearAllMocks();Object.assign(mock.mode,{ready:true,saving:false,error:false});Object.assign(mock.price,{data:[{action:"write",coins:5}],isPending:false,isError:false});mock.unlimited=false;});
afterEach(cleanup);
describe("shared Spark action readiness",()=>{
 it("prevents a paid click while the profile save is in flight, even for unlimited users",()=>{
  mock.mode.ready=false;mock.mode.saving=true;mock.unlimited=true;
  const click=vi.fn();render(<SparkButton type="button" actions={["write"]} onClick={click}>Generate</SparkButton>);
  const button=screen.getByRole("button",{name:/Generate/});expect(button).toBeDisabled();expect(screen.getByText("Saving mode…")).toBeInTheDocument();fireEvent.click(button);expect(click).not.toHaveBeenCalled();
 });
 it("offers an actual retry when prices or mode cannot be read",()=>{
  mock.mode.ready=false;mock.mode.error=true;mock.price.isError=true;
  render(<SparkButton type="button" actions={["write"]}>Generate</SparkButton>);
  expect(screen.getByRole("button",{name:/Generate/})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Retry Spark check"}));expect(mock.mode.retry).toHaveBeenCalledTimes(1);expect(mock.price.refetch).toHaveBeenCalledTimes(1);
 });
 it("uses the confirmed mode and price and retains the supplied click handler",()=>{
  const click=vi.fn();render(<SparkButton type="button" actions={["write"]} onClick={click}>Generate</SparkButton>);
  const button=screen.getByRole("button",{name:/Generate Lite · 5 coins/});expect(button).toBeEnabled();fireEvent.click(button);expect(click).toHaveBeenCalledTimes(1);
 });
});
