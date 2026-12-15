import { act, cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { vi, it, expect, afterEach } from "vitest";
import { ElevationReadout, type HeightProbe } from "@/components/ek/atlas/ElevationReadout";
import { parseMapView } from "@/lib/ek/map-view";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("enables relief for existing map preferences and honours a saved opt-out", () => {
  expect(parseMapView({ grid: true, sky: false })).toMatchObject({
    grid: true,
    sky: false,
    relief: true,
  });
  expect(parseMapView({ relief: false }).relief).toBe(false);
  expect(parseMapView({ relief: "no" }).relief).toBe(true);
});
it("reads land on hover and keeps touch readings briefly after lift, clearing stale heights", () => {
  vi.useFakeTimers();
  const ref = createRef<HeightProbe>();
  const { rerender } = render(
    <ElevationReadout ref={ref} sample={([x]) => (x > 0.5 ? null : 204.8)} />,
  );
  const current = () => screen.queryByLabelText("Ground elevation");
  act(() => ref.current!.read([0.2, 0.3]));
  expect(current()).toHaveTextContent("205 m");
  act(() => ref.current!.read([0.8, 0.3]));
  expect(current()).toBeNull();
  act(() => {
    ref.current!.read([0.2, 0.3], true);
    ref.current!.read(null);
  });
  expect(current()).toHaveTextContent("205 m");
  act(() => {
    vi.advanceTimersByTime(4000);
  });
  expect(current()).toBeNull();
  act(() => ref.current!.read([0.2, 0.3]));
  rerender(<ElevationReadout ref={ref} sample={() => null} />);
  expect(current()).toBeNull();
});
