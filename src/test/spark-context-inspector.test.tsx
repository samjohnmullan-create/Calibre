import {render,screen} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import {SparkContextInspector} from "@/components/ek/SparkContextInspector";
describe("shared Spark inspector",()=>{
 it("distinguishes selected context from a server snapshot",()=>{const {rerender}=render(<SparkContextInspector open scope="selected" description="Scene review" rows={[{label:"Engine",value:"Example"}]}/>);expect(screen.getByText("Selected inputs · validated at generation")).toBeTruthy();expect(screen.getByText("Example")).toBeTruthy();rerender(<SparkContextInspector open scope="resolved" description="Server review" stale/>);expect(screen.getByText("Server-reviewed snapshot")).toBeTruthy();expect(screen.getByRole("status")).toBeTruthy();});
 it("displays the provider scope and does not imply a paid request",()=>{render(<SparkContextInspector open scope="provider" description="Only text is sent">Reviewed text</SparkContextInspector>);expect(screen.getByText("Provider request preview")).toBeTruthy();expect(screen.getByText("Reviewed text")).toBeTruthy();expect(screen.getByText(/does not generate an asset or charge coins/)).toBeTruthy();});
});
