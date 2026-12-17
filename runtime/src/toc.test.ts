/** Tests of the ids and entries of the table of contents. */

import { describe, expect, it } from "bun:test";
import { slug, tocEntries } from "./toc.ts";

describe("slug", () => {
  it.each([
    { name: "words", text: "Key figures", expected: "key-figures" },
    {
      name: "punctuation and edges",
      text: "  Where it hurts?! ",
      expected: "where-it-hurts",
    },
    {
      name: "non-ASCII letters",
      text: "Prodaja čez leto €",
      expected: "prodaja-čez-leto",
    },
    { name: "digits", text: "2026 Q4", expected: "2026-q4" },
    { name: "nothing left", text: "€ / %", expected: "section" },
  ])("$name", ({ text, expected }) => {
    expect(slug(text)).toBe(expected);
  });
});

describe("tocEntries", () => {
  it.each([
    { name: "no headings", headings: [], taken: [], expected: [] },
    {
      name: "levels kept",
      headings: [
        { level: 2, text: "Trends" },
        { level: 3, text: "Latency" },
      ],
      taken: [],
      expected: [
        { id: "trends", level: 2, text: "Trends" },
        { id: "latency", level: 3, text: "Latency" },
      ],
    },
    {
      name: "repeated titles get a suffix",
      headings: [
        { level: 2, text: "Summary" },
        { level: 2, text: "Summary" },
        { level: 2, text: "Summary" },
      ],
      taken: [],
      expected: [
        { id: "summary", level: 2, text: "Summary" },
        { id: "summary-2", level: 2, text: "Summary" },
        { id: "summary-3", level: 2, text: "Summary" },
      ],
    },
    {
      name: "ids already on the page are avoided",
      headings: [{ level: 2, text: "Leaf0" }],
      taken: ["leaf0"],
      expected: [{ id: "leaf0-2", level: 2, text: "Leaf0" }],
    },
    {
      name: "author ids are kept",
      headings: [{ level: 2, text: "Mix", id: "product-mix" }],
      taken: [],
      expected: [{ id: "product-mix", level: 2, text: "Mix" }],
    },
  ])("$name", ({ headings, taken, expected }) => {
    expect(tocEntries(headings, new Set(taken))).toEqual([...expected]);
  });
});
