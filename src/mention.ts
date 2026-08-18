/**
 * Skill mention scanning.
 *
 * This extension never rewrites the user's prompt: the text pi stores and
 * displays is exactly what the user typed (so `/fuck`-style recovery, rewind
 * and re-editing keep working on the original mentions). Instead we *scan* the
 * input for known mentions and the extension injects the skill contents as a
 * separate custom message when the agent starts.
 *
 * Matching rules (kept predictable and safe):
 *   - A mention is the configured trigger followed by `[a-z0-9-]+`.
 *   - The trigger must start the text, follow whitespace, or follow a
 *     non-ASCII character (so `帮我$tdd做这个` works), and the name must end
 *     the text or be followed by whitespace, closing punctuation, or a
 *     non-ASCII character. This is what keeps `echo "$docs"`,
 *     `$monitor->start()` and `path/to/$note` from loading skills when the
 *     trigger is a single character.
 *   - Resolve greedily to the *longest* known skill name that is a prefix
 *     (`$code-review-module` prefers `code-review-module` over `code-review`).
 *   - Unknown names are ignored, so `$nope` stays literal text.
 *   - Any non-whitespace character in front escapes the mention: `\@@name`
 *     is the canonical form, and `$$name` still escapes the default `$` trigger.
 */

import type { MentionSkill } from "./skill-registry.js";
import { DEFAULT_TRIGGER } from "./settings.js";

/** Skill names per the Agent Skills spec: lowercase, hyphen-separated, no trailing hyphen. */
const NAME = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";

/**
 * What may sit directly in front of a mention: start of text, whitespace, or a
 * non-ASCII character. The last case matters for languages that do not space
 * their words — `帮我$tdd做这个` is a deliberate mention — while every ASCII
 * letter, digit and punctuation mark still blocks, which is what keeps
 * `path/to/$docs`, `echo "$docs"` and `40$docs` inert.
 */
export const BOUNDARY = "(?:^|\\s|[^\\x00-\\x7F])";

/**
 * End of text, whitespace, closing punctuation, or a non-ASCII character.
 * `>` is deliberately absent so `$monitor->start()` cannot parse as a mention.
 */
const TERMINATOR = "(?=$|[\\s.,;:!?)\\]}]|[^\\x00-\\x7F])";

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Build the scanner for `trigger`. Exported for tests. */
export function mentionPattern(trigger: string): RegExp {
  return new RegExp(`${BOUNDARY}${escapeRegExp(trigger)}(${NAME})${TERMINATOR}`, "g");
}

/**
 * Scan `input` for known mentions. Returns the mentioned skills in
 * first-mention order, deduplicated. The input text itself is never modified.
 */
export function scanMentions(
  input: string,
  skills: Map<string, MentionSkill>,
  trigger: string = DEFAULT_TRIGGER,
): MentionSkill[] {
  if (!input.includes(trigger) || skills.size === 0) return [];

  const found: MentionSkill[] = [];
  const seen = new Set<string>();

  input.replace(mentionPattern(trigger), (whole, name: string) => {
    const skill = resolveLongestMatch(name, skills);
    if (skill && !seen.has(skill.name)) {
      seen.add(skill.name);
      found.push(skill);
    }
    return whole;
  });

  return found;
}

/** Find the longest known skill whose name is a prefix of `name`. */
function resolveLongestMatch(name: string, skills: Map<string, MentionSkill>): MentionSkill | null {
  let candidate = name;
  while (candidate.length > 0) {
    const skill = skills.get(candidate);
    if (skill) return skill;
    const idx = candidate.lastIndexOf("-");
    if (idx <= 0) break;
    candidate = candidate.slice(0, idx);
  }
  return null;
}
