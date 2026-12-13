import { describe, expect, it } from "vitest";
import { resolveInitialLocale } from "../lib/i18n/locale";

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

describe("resolveInitialLocale", () => {
  it("lets an explicit cookie win over every signal", () => {
    expect(
      resolveInitialLocale({
        localeCookie: "en",
        acceptLanguage: "hil-PH,hil;q=0.9",
        userAgent: ANDROID,
      }),
    ).toBe("en");
    expect(
      resolveInitialLocale({
        localeCookie: "hil",
        acceptLanguage: "en-US,en;q=0.9",
        userAgent: WINDOWS,
      }),
    ).toBe("hil");
    expect(
      resolveInitialLocale({ localeCookie: "tl", acceptLanguage: "en", userAgent: WINDOWS }),
    ).toBe("tl");
  });

  it("decodes a URL-encoded cookie value", () => {
    expect(resolveInitialLocale({ localeCookie: "h%69l" })).toBe("hil");
  });

  it("ignores an unsupported cookie value instead of treating it as a choice", () => {
    expect(resolveInitialLocale({ localeCookie: "ceb", userAgent: WINDOWS })).toBe("en");
    expect(resolveInitialLocale({ localeCookie: "", userAgent: ANDROID })).toBe("hil");
  });

  it("honours Accept-Language asking for Hiligaynon on a desktop", () => {
    expect(resolveInitialLocale({ acceptLanguage: "hil-PH,hil;q=0.9,en;q=0.8" })).toBe("hil");
    expect(resolveInitialLocale({ acceptLanguage: "HIL", userAgent: WINDOWS })).toBe("hil");
  });

  it("defaults a phone or Android device to Hiligaynon", () => {
    expect(resolveInitialLocale({ acceptLanguage: "en-US,en;q=0.9", userAgent: ANDROID })).toBe(
      "hil",
    );
    expect(resolveInitialLocale({ acceptLanguage: "en-US,en;q=0.9", userAgent: IPHONE })).toBe(
      "hil",
    );
    expect(resolveInitialLocale({ userAgent: "Mozilla/5.0 (Linux; Android 13; Tablet)" })).toBe(
      "hil",
    );
  });

  it("maps Filipino and Tagalog to Tagalog", () => {
    expect(resolveInitialLocale({ acceptLanguage: "fil-PH,fil;q=0.9", userAgent: WINDOWS })).toBe(
      "tl",
    );
    expect(resolveInitialLocale({ acceptLanguage: "tl-PH", userAgent: WINDOWS })).toBe("tl");
    expect(resolveInitialLocale({ acceptLanguage: "fil", userAgent: WINDOWS })).toBe("tl");
  });

  it("prefers Hiligaynon over Tagalog when both are offered", () => {
    expect(resolveInitialLocale({ acceptLanguage: "fil, hil;q=0.8" })).toBe("hil");
  });

  it("returns English for an untouched desktop and for empty signals", () => {
    expect(resolveInitialLocale({ acceptLanguage: "en-US,en;q=0.9", userAgent: WINDOWS })).toBe(
      "en",
    );
    expect(resolveInitialLocale({})).toBe("en");
    expect(resolveInitialLocale()).toBe("en");
  });
});
