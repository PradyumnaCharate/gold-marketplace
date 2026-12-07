import { describe, expect, it } from "vitest";
import { clip, clipDescription, clipTitle } from "@/lib/seo-text";
import { flattenCategories, sortCategories } from "@/lib/catalog-tree";
import { formatINR } from "@/lib/money";

describe("seo text", () => {
  it("clips at a word boundary with an ellipsis", () => {
    const t = clipTitle("Exquisite handcrafted 22 karat gold Kundan and Polki bridal necklace set with matching earrings");
    expect(t.length).toBeLessThanOrEqual(70);
    expect(t.endsWith("…")).toBe(true);
    expect(clip("short", 70)).toBe("short");
    expect(clipDescription("x".repeat(5000)).length).toBe(160);
  });
});
describe("categories", () => {
  const tree = [
    { id: "2", name: "B", slug: "b", imageUrl: null, position: 1, children: [{ id: "4", name: "B2", slug: "b2", imageUrl: null, position: 1 }, { id: "3", name: "B1", slug: "b1", imageUrl: null, position: 0 }] },
    { id: "1", name: "A", slug: "a", imageUrl: null, position: 1 },
    { id: "0", name: "Z", slug: "z", imageUrl: null, position: 0 },
  ];
  it("orders by position then name at every level", () => {
    const s = sortCategories(tree);
    expect(s.map((c) => c.slug)).toEqual(["z", "a", "b"]);
    expect(s[2].children?.map((c) => c.slug)).toEqual(["b1", "b2"]);
  });
  it("flattens every depth with its trail", () => {
    const f = flattenCategories(sortCategories(tree));
    expect(f.map((c) => c.slug)).toEqual(["z", "a", "b", "b1", "b2"]);
    expect(f[3].trail).toEqual([{ name: "B", slug: "b" }]);
  });
});
describe("money", () => {
  it("groups Indian style for huge amounts", () => {
    expect(formatINR(5_680_000_000_00)).toBe("₹5,68,00,00,000");
    expect(formatINR(0)).toBe("₹0");
  });
});
