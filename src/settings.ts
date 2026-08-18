/**
 * Mention trigger configuration.
 *
 * Settings live in `<agentDir>/extension-settings/pi-skills-mention.json`,
 * matching the convention other pi extensions follow:
 *
 *     { "trigger": "@@" }
 *
 * The default stays `$`. A doubled sigil such as `@@` is worth considering
 * because single-character triggers share their shape with ordinary code
 * (`$design = ...`, `echo "$docs"`), but changing the default would break
 * existing prompts, so it is opt-in.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export const DEFAULT_TRIGGER = "$";

const MAX_TRIGGER_LENGTH = 4;

/**
 * Characters a mention name is built from. A trigger may not contain these:
 * `@n` followed by `ote` would be indistinguishable from `@` + `note`.
 */
const NAME_CHAR = /[a-z0-9-]/;

/**
 * `/` is rejected by pi's editor as an autocomplete trigger (it reserves the
 * slash menu), and `\` is our escape character.
 */
const RESERVED_CHARS = new Set(["/", "\\"]);

export interface MentionSettings {
  trigger: string;
}

export interface LoadedMentionSettings {
  settings: MentionSettings;
  /** Set when the stored config was unusable and defaults were substituted. */
  warning?: string;
}

export function settingsPath(): string {
  return join(getAgentDir(), "extension-settings", "pi-skills-mention.json");
}

/** Explain why `value` cannot be a trigger, or `null` when it can. */
export function triggerError(value: unknown): string | null {
  if (typeof value !== "string") {
    return `trigger must be a string, got ${typeof value}`;
  }
  if (value.length === 0) {
    return "trigger must not be empty";
  }
  if (value.length > MAX_TRIGGER_LENGTH) {
    return `trigger must be at most ${MAX_TRIGGER_LENGTH} characters, got ${value.length} (${JSON.stringify(value)})`;
  }
  for (const char of value) {
    if (/\s/.test(char)) {
      return `trigger must not contain whitespace (${JSON.stringify(value)})`;
    }
    if (RESERVED_CHARS.has(char)) {
      return `trigger must not contain ${JSON.stringify(char)} — reserved by pi's slash menu and the \\ escape (${JSON.stringify(value)})`;
    }
    if (NAME_CHAR.test(char)) {
      return `trigger must not contain ${JSON.stringify(char)} — it is part of a skill name, so the mention could not be parsed (${JSON.stringify(value)})`;
    }
  }
  return null;
}

/**
 * Read the trigger from disk. A missing file is normal and silent; a broken
 * one falls back to the default and reports why, so a typo in the config is
 * visible instead of quietly ignored.
 */
export function loadMentionSettings(path = settingsPath()): LoadedMentionSettings {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return { settings: { trigger: DEFAULT_TRIGGER } };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      settings: { trigger: DEFAULT_TRIGGER },
      warning: `${path}: invalid JSON (${detail}) — using default trigger ${DEFAULT_TRIGGER}`,
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      settings: { trigger: DEFAULT_TRIGGER },
      warning: `${path}: expected a JSON object — using default trigger ${DEFAULT_TRIGGER}`,
    };
  }

  const trigger = (parsed as Record<string, unknown>).trigger;
  if (trigger === undefined) {
    return { settings: { trigger: DEFAULT_TRIGGER } };
  }

  const error = triggerError(trigger);
  if (error) {
    return {
      settings: { trigger: DEFAULT_TRIGGER },
      warning: `${path}: ${error} — using default trigger ${DEFAULT_TRIGGER}`,
    };
  }

  return { settings: { trigger: trigger as string } };
}
