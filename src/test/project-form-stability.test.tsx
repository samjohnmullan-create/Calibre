import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/_authenticated/projects";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }), useNavigate: () => vi.fn(), Link: () => null, getRouteApi: () => ({ useRouteContext: () => ({ user: { id: "u1" } }) }) }));
vi.mock("@/lib/ek/api", () => ({ projectsQuery: () => ({ queryKey: ["projects"], queryFn: async () => [] }), qk: { projects: ["projects"] } }));
vi.mock("@/lib/ek/prefs", () => ({ usePrefs: () => ({ data: { stored: true, intent: "world" } }), useSavePrefs: () => ({ mutate: () => {}, mutateAsync: async () => {} }) }));
vi.mock("@/components/ek/ThemePicker", () => ({ ThemePickerButton: () => null, FeatureToggles: () => null }));
vi.mock("@/components/ek/Onboarding", () => ({ Onboarding: () => null }));
vi.mock("@/components/ek/FeedbackDialog", () => ({ FeedbackDialog: () => null }));

describe("New project selection stability", () => {
  it("preserves form input and focused control when the parent refreshes", () => {
    const Page = Route.options.component;
    if (!Page) throw new Error("Missing projects page");
    const client = new QueryClient();
    client.setQueryData(["projects"], []);
    const ui = () => <QueryClientProvider client={client}><Page /></QueryClientProvider>;
    const { rerender } = render(ui());
    const name = screen.getByLabelText("Project name");
    fireEvent.change(name, { target: { value: "My world" } });
    name.focus();
    rerender(ui());
    expect(screen.getByLabelText("Project name")).toBe(name);
    expect(name).toHaveValue("My world");
    expect(name).toHaveFocus();
  });
});