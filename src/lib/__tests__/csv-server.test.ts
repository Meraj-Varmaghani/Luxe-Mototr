import { describe, expect, it } from "vitest";
import { csvCell } from "../csv-server";

describe("csvCell", () => {
  it("quotes plain text", () => {
    expect(csvCell("سلام")).toBe('"سلام"');
    expect(csvCell(42)).toBe('"42"');
    expect(csvCell(null)).toBe('""');
  });

  it("doubles embedded quotes", () => {
    expect(csvCell('he said "hi"')).toBe('"he said ""hi"""');
  });

  it("neutralises every formula lead-in, including tab and CR", () => {
    for (const lead of ["=", "+", "-", "@", "\t"]) {
      expect(csvCell(`${lead}HYPERLINK("http://x")`)).toBe(`"'${lead}HYPERLINK(""http://x"")"`);
    }
    // A lone CR becomes a space, which also stops the formula from running.
    expect(csvCell('\rHYPERLINK("http://x")')).toBe('" HYPERLINK(""http://x"")"');
  });

  it("turns CRLF and lone CR into a space so the row stays one line", () => {
    expect(csvCell("a\r\nb")).toBe('"a b"');
    expect(csvCell("a\rb")).toBe('"a b"');
    expect(csvCell("a\nb")).toBe('"a b"');
  });

  it("strips NUL and other control bytes before testing the formula prefix", () => {
    expect(csvCell("a\u0000b")).toBe('"ab"');
    expect(csvCell("\u0000=1+1")).toBe('"\'=1+1"');
    expect(csvCell("x\u0007y")).toBe('"xy"');
  });
});
