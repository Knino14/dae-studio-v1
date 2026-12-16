import { afterEach, describe, expect, it, vi } from "vitest";
import { isStandaloneOffline } from "@/studio/offline";

afterEach(() => vi.unstubAllGlobals());

describe("standalone offline detection", () => {
  it("enables local-only behavior for the downloaded file", () => {
    vi.stubGlobal("window", { location: { protocol: "file:" } });
    expect(isStandaloneOffline()).toBe(true);
  });

  it("keeps accounts and cloud sync available on the web", () => {
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    expect(isStandaloneOffline()).toBe(false);
  });
});
