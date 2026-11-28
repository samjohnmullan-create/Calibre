import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";

const { setMode } = vi.hoisted(() => ({ setMode: vi.fn() }));
vi.mock("@/lib/ek/prefs", () => ({ useSparkMode: () => ["lite", setMode] }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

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