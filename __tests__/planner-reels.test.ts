import { describe, expect, it } from "vitest";
import { setSocialPlatformOption, trialMode } from "../planner/src/lib/social-options";

describe("Instagram Reel audience", () => {
  it.each(["MANUAL", "SS_PERFORMANCE"])("keeps %s on its own Reel only", (value) => {
    const original = { thumbOffsetMs: 200 };
    const trial = setSocialPlatformOption("instagram", original, "trialGraduation", value);
    expect(original).toEqual({ thumbOffsetMs: 200 });
    expect(trial).toEqual({ format: "reel", thumbOffsetMs: 200, trialGraduation: value });
    expect(trialMode(JSON.parse(JSON.stringify(trial)))?.value).toBe(value);
    expect(setSocialPlatformOption("instagram", trial, "trialGraduation", undefined))
      .toEqual({ format: "reel", thumbOffsetMs: 200 });
    for (const format of ["post", "story"]) {
      const changed = setSocialPlatformOption("instagram", trial, "format", format);
      expect(changed).not.toHaveProperty("trialGraduation");
      expect(trialMode(setSocialPlatformOption("instagram", changed, "format", "reel"))).toBeUndefined();
    }
  });
});
