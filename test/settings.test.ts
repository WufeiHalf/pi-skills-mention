import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_TRIGGER, loadMentionSettings, triggerError } from "../src/settings.js";

const dirs: string[] = [];

function configFile(contents: string): string {
  const dir = mkdtempSync(join(tmpdir(), "pi-skills-mention-settings-"));
  dirs.push(dir);
  const path = join(dir, "pi-skills-mention.json");
  writeFileSync(path, contents, "utf8");
  return path;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("triggerError", () => {
  it("accepts symbol triggers of one to four characters", () => {
    for (const trigger of ["$", "@@", "##", "%", "::", "@@@@", "!!"]) {
      expect(triggerError(trigger)).toBeNull();
    }
  });

  it("rejects anything that is not a non-empty string", () => {
    expect(triggerError(undefined)).toMatch(/must be a string/);
    expect(triggerError(42)).toMatch(/must be a string/);
    expect(triggerError("")).toMatch(/must not be empty/);
  });

  it("rejects triggers longer than four characters", () => {
    expect(triggerError("@@@@@")).toMatch(/at most 4/);
  });

  it("rejects whitespace", () => {
    expect(triggerError("@ @")).toMatch(/whitespace/);
  });

  it("rejects characters pi reserves", () => {
    // `/` is refused by pi's editor as an autocomplete trigger; `\` is our escape.
    expect(triggerError("/")).toMatch(/reserved/);
    expect(triggerError("\\\\")).toMatch(/reserved/);
  });

  it("rejects characters that skill names are made of", () => {
    // `@n` + `ote` would be indistinguishable from `@` + `note`.
    for (const trigger of ["n", "@n", "-", "@1"]) {
      expect(triggerError(trigger)).toMatch(/part of a skill name/);
    }
  });
});

describe("loadMentionSettings", () => {
  it("defaults when the config file is absent", () => {
    const loaded = loadMentionSettings(join(tmpdir(), "definitely-not-here-8f2c.json"));
    expect(loaded.settings.trigger).toBe(DEFAULT_TRIGGER);
    expect(loaded.warning).toBeUndefined();
  });

  it("reads a valid trigger", () => {
    const loaded = loadMentionSettings(configFile('{"trigger": "##"}'));
    expect(loaded.settings.trigger).toBe("##");
    expect(loaded.warning).toBeUndefined();
  });

  it("defaults silently when trigger is omitted", () => {
    const loaded = loadMentionSettings(configFile('{"other": true}'));
    expect(loaded.settings.trigger).toBe(DEFAULT_TRIGGER);
    expect(loaded.warning).toBeUndefined();
  });

  it("reports invalid JSON instead of failing silently", () => {
    const loaded = loadMentionSettings(configFile("{nope"));
    expect(loaded.settings.trigger).toBe(DEFAULT_TRIGGER);
    expect(loaded.warning).toMatch(/invalid JSON/);
  });

  it("reports a non-object config", () => {
    const loaded = loadMentionSettings(configFile('["@@"]'));
    expect(loaded.settings.trigger).toBe(DEFAULT_TRIGGER);
    expect(loaded.warning).toMatch(/expected a JSON object/);
  });

  it("reports an unusable trigger and names the offending value", () => {
    const loaded = loadMentionSettings(configFile('{"trigger": "/"}'));
    expect(loaded.settings.trigger).toBe(DEFAULT_TRIGGER);
    expect(loaded.warning).toMatch(/reserved/);
    expect(loaded.warning).toContain(DEFAULT_TRIGGER);
  });
});
