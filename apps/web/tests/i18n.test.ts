import { describe, expect, it } from "vitest";
import { en } from "../lib/i18n/en";
import { hil } from "../lib/i18n/hil";
import { tl } from "../lib/i18n/tl";

describe("i18n dictionaries", () => {
  it("cover every English key in Tagalog and Hiligaynon", () => {
    const keys = Object.keys(en) as Array<keyof typeof en>;
    expect(keys.filter((key) => !tl[key])).toEqual([]);
    expect(keys.filter((key) => !hil[key])).toEqual([]);
  });

  it("do not keep empty translations", () => {
    for (const [locale, dictionary] of [
      ["en", en],
      ["tl", tl],
      ["hil", hil],
    ] as const) {
      const empty = Object.entries(dictionary)
        .filter(([, value]) => !value?.trim())
        .map(([key]) => `${locale}:${key}`);
      expect(empty).toEqual([]);
    }
  });

  it("do not carry overlay keys the English dictionary never declares", () => {
    for (const [locale, dictionary] of [
      ["tl", tl],
      ["hil", hil],
    ] as const) {
      const stray = Object.keys(dictionary).filter((key) => !(key in en));
      expect(stray.map((key) => `${locale}:${key}`)).toEqual([]);
    }
  });
});
