import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";

const { setMode,status,retry } = vi.hoisted(() => ({ setMode: vi.fn(),status:{ready:true,saving:false,error:false},retry:vi.fn() }));
vi.mock("@/lib/ek/prefs", () => ({ useSparkMode: () => ["lite", setMode,{...status,retry}] }));

afterEach(() => { cleanup(); vi.clearAllMocks();Object.assign(status,{ready:true,saving:false,error:false}); });

describe("Spark mode choice", () => {
  it("saves Thinking without triggering a surrounding generation action", () => {
    const generate = vi.fn();
    render(<div onClick={generate}><SparkModeSwitch compact /></div>);
    fireEvent.click(screen.getAllByRole("radio")[1] as HTMLElement);
    expect(setMode).toHaveBeenCalledExactlyOnceWith("thinking");
    expect(generate).not.toHaveBeenCalled();
  });

  it("does not save again when choosing the current mode", () => {
    render(<SparkModeSwitch compact />);
    fireEvent.click(screen.getAllByRole("radio")[0] as HTMLElement);
    expect(setMode).not.toHaveBeenCalled();
  });

  it("cannot change modes while the generation control is busy", () => {
    render(<SparkModeSwitch compact disabled />);
    fireEvent.click(screen.getAllByRole("radio")[1] as HTMLElement);
    expect(setMode).not.toHaveBeenCalled();
  });
});
it("does not allow another mode change before the saved preference is confirmed",()=>{Object.assign(status,{ready:false,saving:true});render(<SparkModeSwitch compact/>);fireEvent.click(screen.getAllByRole("radio")[1]);expect(setMode).not.toHaveBeenCalled();expect(screen.getAllByRole("radio").every(b=>(b as HTMLButtonElement).disabled)).toBe(true);});
it("provides a free retry if the mode cannot be read",()=>{Object.assign(status,{ready:false,error:true});render(<SparkModeSwitch compact/>);fireEvent.click(screen.getByRole("button",{name:"Retry mode"}));expect(retry).toHaveBeenCalledTimes(1);});
