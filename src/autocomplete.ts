/**
 * Trigger-driven skill autocompletion for pi's TUI input editor.
 *
 * Wraps the existing autocomplete provider so that when the cursor sits inside
 * a `<trigger><partial>` token, we present the list of mention-addressable
 * skills instead of the default file/command completions. All other contexts
 * delegate to the wrapped provider unchanged.
 *
 * Multi-character triggers work because pi only auto-opens the popup on a
 * *single* character (`editor.js` skips trigger strings longer than one char,
 * and requires whitespace or line-start before the character). Once a popup is
 * open, every further keystroke re-queries the provider, so we register the
 * trigger's first character and answer again when the rest arrives. With a
 * trigger of `@@`, that first character is `@`, which pi already uses for file
 * completion — so `@` keeps listing files and `@@` switches to skills.
 */

import type {
  AutocompleteItem,
  AutocompleteProvider,
  AutocompleteSuggestions,
} from "@earendil-works/pi-tui";
import { fuzzyFilter } from "@earendil-works/pi-tui";
import { BOUNDARY, escapeRegExp } from "./mention.js";
import type { MentionSkill } from "./skill-registry.js";
import { DEFAULT_TRIGGER } from "./settings.js";

export interface MentionAutocompleteOptions {
  /** Live skill index; re-resolved each call so new skills appear without reload. */
  getSkills(): Map<string, MentionSkill>;
  /** Configured mention trigger. Defaults to `$`. */
  trigger?: string;
}

/** Matches a mention being typed: the trigger at a token boundary, plus a partial name. */
function tokenPattern(trigger: string): RegExp {
  return new RegExp(`${BOUNDARY}${escapeRegExp(trigger)}([a-z0-9-]*)$`);
}

/**
 * Matches an incomplete multi-character trigger at a token boundary — `@` when
 * the trigger is `@@`. Returns null for single-character triggers, which have
 * no partial form.
 */
function partialTriggerPattern(trigger: string): RegExp | null {
  if (trigger.length < 2) return null;
  const prefixes = [];
  for (let length = trigger.length - 1; length >= 1; length--) {
    prefixes.push(escapeRegExp(trigger.slice(0, length)));
  }
  return new RegExp(`${BOUNDARY}(?:${prefixes.join("|")})$`);
}

export function createMentionAutocompleteProvider(
  inner: AutocompleteProvider,
  opts: MentionAutocompleteOptions,
): AutocompleteProvider {
  const trigger = opts.trigger ?? DEFAULT_TRIGGER;
  const tokenRe = tokenPattern(trigger);
  const partialRe = partialTriggerPattern(trigger);

  return {
    triggerCharacters: [trigger[0]!],

    async getSuggestions(
      lines: string[],
      cursorLine: number,
      cursorCol: number,
      options: { signal: AbortSignal; force?: boolean },
    ): Promise<AutocompleteSuggestions | null> {
      const currentLine = lines[cursorLine] ?? "";
      const beforeCursor = currentLine.slice(0, cursorCol);

      const match = tokenRe.exec(beforeCursor);
      if (match) {
        const partial = match[1]!.toLowerCase();
        const items = suggestSkills(opts.getSkills(), partial, trigger);
        if (items.length === 0) return null;
        return { items, prefix: `${trigger}${match[1]}` };
      }

      // Half-typed multi-character trigger. Let the wrapped provider answer
      // first — for `@@` that keeps pi's file completion on a lone `@` — and
      // only step in when it has nothing, so the popup stays open long enough
      // to type the rest of the trigger.
      if (partialRe?.test(beforeCursor)) {
        const delegated = await inner.getSuggestions(lines, cursorLine, cursorCol, options);
        if (delegated) return delegated;
        const items = suggestSkills(opts.getSkills(), "", trigger);
        if (items.length === 0) return null;
        return { items, prefix: beforeCursor.slice(beforeCursor.length - triggerPrefixLength(beforeCursor, trigger)) };
      }

      return inner.getSuggestions(lines, cursorLine, cursorCol, options);
    },

    applyCompletion(
      lines: string[],
      cursorLine: number,
      cursorCol: number,
      item: AutocompleteItem,
      prefix: string,
    ) {
      // Only take over for mention completions — an item we produced, i.e.
      // the trigger followed by a name we know. Everything else (slash
      // commands, `@`/file paths) must be handed back to the wrapped provider;
      // pi's native applyCompletion re-adds the leading `/` / `@` that its
      // suggestion `item.value` deliberately omits. Intercepting those would
      // drop the prefix and break native commands like `/reload`.
      if (!isMentionItem(item, trigger, opts.getSkills())) {
        return inner.applyCompletion(lines, cursorLine, cursorCol, item, prefix);
      }

      const currentLine = lines[cursorLine] ?? "";
      const beforePrefix = currentLine.slice(0, cursorCol - prefix.length);
      const afterCursor = currentLine.slice(cursorCol);
      const newLines = [...lines];
      newLines[cursorLine] = `${beforePrefix}${item.value}${afterCursor}`;
      return {
        lines: newLines,
        cursorLine,
        cursorCol: beforePrefix.length + item.value.length,
      };
    },

    shouldTriggerFileCompletion(lines: string[], cursorLine: number, cursorCol: number) {
      return inner.shouldTriggerFileCompletion?.(lines, cursorLine, cursorCol) ?? true;
    },
  };
}

/**
 * True when `item` is one we produced. Checking the resolved name rather than
 * just the sigil keeps us from hijacking pi's own `@file` suggestions when the
 * trigger starts with `@`.
 */
function isMentionItem(
  item: AutocompleteItem,
  trigger: string,
  skills: Map<string, MentionSkill>,
): boolean {
  return item.value.startsWith(trigger) && skills.has(item.value.slice(trigger.length));
}

/** How many characters of the trigger are already typed at the end of `text`. */
function triggerPrefixLength(text: string, trigger: string): number {
  for (let length = trigger.length - 1; length >= 1; length--) {
    if (text.endsWith(trigger.slice(0, length))) return length;
  }
  return 0;
}

/**
 * Rank skills for `partial`: exact-prefix matches first, then looser fuzzy
 * hits, so `$impv` still finds `improve-setup` without burying `$imp`'s
 * literal prefix match.
 */
function suggestSkills(
  skills: Map<string, MentionSkill>,
  partial: string,
  trigger: string,
): AutocompleteItem[] {
  const all = [...skills.values()];
  if (partial === "") return all.map((skill) => toItem(skill, trigger));

  const ranked = fuzzyFilter(all, partial, (skill) => skill.name.toLowerCase());
  const prefixHits: AutocompleteItem[] = [];
  const fuzzyHits: AutocompleteItem[] = [];
  for (const skill of ranked) {
    const item = toItem(skill, trigger);
    if (skill.name.toLowerCase().startsWith(partial)) prefixHits.push(item);
    else fuzzyHits.push(item);
  }
  return [...prefixHits, ...fuzzyHits];
}

function toItem(skill: MentionSkill, trigger: string): AutocompleteItem {
  return {
    value: `${trigger}${skill.name}`,
    label: `${trigger}${skill.name}`,
    description: describeSkill(skill),
  };
}

function describeSkill(skill: MentionSkill): string {
  const path = skill.filePath.replace(/(^|\/)(SKILL\.md|\w+\.md)$/i, "");
  return `skill${path ? ` · ${path}` : ""}`;
}
