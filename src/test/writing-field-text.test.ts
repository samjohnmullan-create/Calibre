import { describe, expect, it } from "vitest";
import { chooseWritingFieldLink, editWritingField, writingFieldView } from "@/lib/ek/writing-field-text";
import { writingToken } from "@/lib/ek/writing-links";
const a = {name:"Alex",id:"11111111-1111-4111-8111-111111111111"};
const b = {name:"Alex",id:"22222222-2222-4222-8222-222222222222"};
const A = writingToken(a), B = writingToken(b);
describe("readable writing fields", () => {
  it("keeps different canonical IDs for identical names", () => {
    expect(writingFieldView(A+" and "+B).text).toBe("@Alex and @Alex");
    expect(editWritingField(A+" and "+B,"@Alex and @Alex arrived",23)).toBe(A+" and "+B+" arrived");
  });
  it("uses the caret to preserve the correct duplicate when one is removed", () => {
    expect(editWritingField(A+" "+B,"@Alex",0)).toBe(B);
    expect(editWritingField(A+" "+B,"@Alex",5)).toBe(A);
  });
  it("preserves untouched links when editing surrounding text", () => {
    expect(editWritingField("Meet "+A+" today","Go meet @Alex today",8)).toBe("Go meet "+A+" today");
  });
  it("unlinks a changed name without guessing another ID", () => {
    expect(editWritingField(A+" and "+B,"@Alec and @Alex",5)).toBe("@Alec and "+B);
  });
  it("creates a new mention while leaving existing mentions intact", () => {
    expect(chooseWritingFieldLink(A+" meets @Al",12,15,b)).toEqual({value:A+" meets "+B+" ",caret:18});
  });
  it("does not overwrite an existing linked label by choosing over it", () => {
    expect(chooseWritingFieldLink(A,0,5,b)).toBeNull();
  });
});
