import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {SparkButton} from "@/components/ek/SparkButton";
const mocks=vi.hoisted(()=>({status:{ready:true,saving:false,error:false,retry:vi.fn()},mode:"lite",price:{data:[{action:"text",coins:2}],isPending:false,isError:false,refetch:vi.fn()},change:vi.fn()}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>mocks.price}));
vi.mock("@/lib/ek/beta",()=>({pricesQuery:{},useCoinAccess:()=>({data:false})}));
vi.mock("@/lib/ek/prefs",()=>({useSparkMode:()=>[mocks.mode,mocks.change,mocks.status]}));
afterEach(()=>{cleanup();vi.clearAllMocks();Object.assign(mocks.status,{ready:true,saving:false,error:false});Object.assign(mocks.price,{isError:false,isPending:false});});
describe("Spark button confirmed mode and cost",()=>{
 it("blocks generation while preferences save and restores it after confirmation",()=>{const generate=vi.fn();mocks.status.ready=false;mocks.status.saving=true;const view=render(<SparkButton actions={["text"]} onClick={generate}>Generate</SparkButton>);const b=screen.getByRole("button",{name:/Generate Saving mode/});expect(b).toBeDisabled();fireEvent.click(b);expect(generate).not.toHaveBeenCalled();mocks.status.ready=true;mocks.status.saving=false;view.rerender(<SparkButton actions={["text"]} onClick={generate}>Generate</SparkButton>);fireEvent.click(screen.getByRole("button",{name:/Generate Lite/}));expect(generate).toHaveBeenCalledTimes(1);});
 it("blocks a stale price after a failed read and allows a free retry",()=>{mocks.price.isError=true;const generate=vi.fn();render(<SparkButton actions={["text"]} onClick={generate}>Generate</SparkButton>);expect(screen.getByRole("button",{name:/Generate Cost unavailable/})).toBeDisabled();fireEvent.click(screen.getByRole("button",{name:"Retry cost"}));expect(mocks.price.refetch).toHaveBeenCalledTimes(1);expect(generate).not.toHaveBeenCalled();});
});
