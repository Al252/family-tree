import { describe, expect, it } from "vitest";
import { linkPieces, namesInShort, tidyMessage, whenLabel } from "@/lib/board";

describe("board messages", () => {
  it("tidies stray space but keeps paragraphs", () => {
    expect(tidyMessage("  Hi all  \r\n\r\n\r\n\r\nSee you there \n")).toBe("Hi all\n\nSee you there");
    expect(tidyMessage(" \n\t ")).toBe("");
  });

  it("links web addresses and nothing else", () => {
    expect(linkPieces("Photos: https://example.com/a?b=1. Lovely!")).toEqual([
      { text: "Photos: " },
      { text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { text: ". Lovely!" },
    ]);
    expect(linkPieces("(see https://example.com/x)").map((p) => p.href)).toEqual([undefined, "https://example.com/x", undefined]);
    expect(linkPieces("https://en.wikipedia.org/wiki/Hart_(name)")[0].href).toBe("https://en.wikipedia.org/wiki/Hart_(name)");
    expect(linkPieces("javascript:alert(1) data:text/html,x").every((p) => !p.href)).toBe(true);
    // Whatever is linked, no text is lost.
    const s = "a https:// b http://x.y, c";
    expect(linkPieces(s).map((p) => p.text).join("")).toBe(s);
  });

  it("says when in words", () => {
    const now = new Date(2026, 11, 24, 15, 0);
    expect(whenLabel(new Date(2026, 11, 24, 14, 59, 30), now)).toBe("Just now");
    expect(whenLabel(new Date(2026, 11, 24, 14, 48), now)).toBe("12 min ago");
    expect(whenLabel(new Date(2026, 11, 24, 9, 5), now)).toBe("09:05");
    expect(whenLabel(new Date(2026, 11, 23, 9, 5), now)).toBe("Yesterday, 09:05");
    expect(whenLabel(new Date(2025, 2, 3, 9, 5), now)).toBe("3 Mar 2025, 09:05");
  });

  it("names readers briefly", () => {
    expect(namesInShort([])).toBe("");
    expect(namesInShort(["Ruth"])).toBe("Ruth");
    expect(namesInShort(["Ruth", "Sam"])).toBe("Ruth and Sam");
    expect(namesInShort(["Ruth", "Sam", "Tom"])).toBe("Ruth, Sam and Tom");
    expect(namesInShort(["Ruth", "Sam", "Tom", "Una", "Vi"])).toBe("Ruth, Sam and 3 others");
  });
});
