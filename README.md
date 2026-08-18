# pi-skills-mention

> **Codex-style `$` skill mentions for Pi** · type `$` to pull up the skill list, and reference any number of skills from anywhere in a prompt.

<p align="center">
  <img alt="pi-skills-mention demo" src="https://raw.githubusercontent.com/WufeiHalf/pi-skills-mention/master/media/poster.png" width="720">
</p>

**pi-skills-mention** brings [Codex]-style `$` mentions of skills to the [Pi coding agent]. Instead of remembering `/skill:name` — which only works at the *start* of a message and expands one skill at a time — you write `$` + a skill name **anywhere** in any prompt:

```
review this code with $code-review, then polish the summary with $humanize
```

Type `$` in the input editor and the skill list appears **immediately** — filter as you type, accept with Enter, mention many at once. Just like Codex.

> [**中文文档** → `README.zh.md`](README.zh.md)

---

## ✨ Features

- **`$` anywhere** — mention skills in the middle or end of any message, not just at the start.
- **Multiple at once** — `$code-review $humanize` loads any number of skills in a single message.
- **Instant autocomplete** — type `$` and the skill list pops up immediately; filter live as you type.
- **Safe by default** — only *known* skill names load, and a mention must stand on its own: `$PATH`, `echo "$docs"`, `$monitor->start()`, `path/to/$docs` and `price=40$docs` all pass through untouched.
- **Configurable trigger** — keep `$`, or set it to `@@` (or any symbol) if your prompts carry a lot of pasted code.
- **Prompt never rewritten** — pi stores and displays exactly what you typed, so `/fuck`-style recovery, rewind and re-editing always see your original `$skill` mentions.
- **Escape hatch** — `$$name` renders as a literal `$name`.

---

## Install

```bash
pi install npm:pi-skills-mention
```

Or run from source while developing:

```bash
pi -e /path/to/pi-skills-mention/src/index.ts
```

Restart pi (or `/reload`) after installing, then type `$` in the editor to try it.

---

## Configuration

Optional, at `~/.pi/agent/extension-settings/pi-skills-mention.json`:

```json
{ "trigger": "$" }
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | string | `"$"` | The mention sigil. 1–4 characters. |

A trigger may not contain whitespace, `/` (pi's editor reserves it for the slash menu and refuses it as an autocomplete trigger), `\` (the escape character), or any character a skill name is built from (`a-z`, `0-9`, `-`) — `@n` followed by `ote` would be indistinguishable from `@` followed by `note`.

An unusable trigger is reported at session start and the default is used, so a typo is visible instead of silently ignored. Changes take effect on `/reload`.

**Why you might want `@@`.** A single-character sigil shares its shape with variables in shell, PHP and JavaScript. The boundary rules below make `$` far safer than a bare scan, but they cannot help with `$design = new Design();` — that is syntactically identical to a deliberate mention. Counted across one user's projects, `$<skill-name>` appeared 365 times in real code while `@@<skill-name>` appeared zero times. Multi-character triggers work because pi re-queries the autocomplete provider on every keystroke while the popup is open, so `@` still lists files and `@@` switches to skills.

## Usage

Mention any skill by name, anywhere:

```
$tdd 实现这个功能
先审查 $code-review 再提交
帮我把这份总结 $humanize 一下，顺便 $rewrite 精简
$code-review 与 $humanize 帮我审查 auth 模块的改动，并把结论润色成自然的中文。
```

Each `$skill-name` loads that skill's full `SKILL.md` instructions before the agent runs — the same `<skill ...>` blocks pi itself uses for `/skill:name`. Your prompt itself is **never rewritten**: pi stores and displays exactly what you typed (with the `$skill` mentions), and the skill contents arrive as a separate context message. The TUI renders it as a compact `✦ skills-mention: name + name (ctrl+o to expand)` line — expand it to see the full skill contents.

Because the stored prompt is your original text, prompt-recovery commands like `/fuck` (pi-wtf), rewind and re-editing all work on your original mentions — no skill-text dump in the editor.

**Autocomplete:** press `$`, the skill picker opens immediately with the full list. Keep typing to narrow it. Press Enter (or arrow + Enter) to insert the selected `$skill-name`.

### Tips & edges

- **Loaded-skills rendering** — mentioned skills show up in the chat as one compact line (`✦ skills-mention: a + b`, `ctrl+o` to expand the full contents). Skills already loaded on the same session branch are not injected again.
- **Mention boundaries** — a mention must start the message, follow whitespace, or follow a non-ASCII character (so `帮我$tdd做这个` works), and must end the message or be followed by whitespace, closing punctuation, or a non-ASCII character. Anything else in front escapes it, which is also why `$$name` stays literal.
- **Fuzzy autocomplete** — `$` matching is fuzzy, not prefix-only: `$impv` matches `improve-codebase`-style skills (letters in order, not necessarily consecutive). Prefix matches still rank first.
- Skills resolve greedily to the **longest known match**: if both `code-review` and `code-review-module` exist, `$code-review-module` uses the bigger one.
- A token that isn't a known skill stays literal — `$HOME`, `$PATH`, `$(cmd)` are untouched.
- Use `$$name` to force a literal `$name`.
- Skill names come from the same set pi already loaded into the session (`systemPromptOptions.skills`), kept in sync every turn; on the very first turn it falls back to pi's own discovery (`~/.pi/agent/skills`, `<cwd>/.pi/skills`, `~/.agents/skills`, ancestor `.agents/skills`).

---

## How it works

| Module | Role |
| --- | --- |
| `src/mention.ts` | `$token` → skill-block expansion |
| `src/autocomplete.ts` | `$`-triggered autocomplete provider wrapper |
| `src/discover.ts` | session skill cache + first-turn discovery |
| `src/skill-registry.ts` | skill indexing + block building |

- **Discovery** uses the skills pi already loaded into the session; on the first turn it falls back to pi's exported `loadSkills` seeder.
- **Expansion** happens in the `input` event (via `transform`), so `$` works on every turn and in any position — escaping pi's single-start-only `/skill:` limitation.
- **Autocomplete** wraps pi's built-in provider through `ctx.ui.addAutocompleteProvider`: it only takes over when the cursor sits inside a `$` mention token, otherwise it delegates to the original (commands, files, `@`-paths …). **Native `/` commands and `/skill:` are never disabled** — `$` is purely additive.

---

## Development

```bash
npm install
npm test          # unit tests (expansion + autocomplete)
npm run typecheck
npm run build
npm pack          # inspect publish contents
```

## Gallery preview

The image below is what shows up on the [pi.dev package gallery](https://pi.dev/):

<p align="center">
  <img alt="pi.dev gallery card" src="https://raw.githubusercontent.com/WufeiHalf/pi-skills-mention/master/media/poster.png" width="640">
</p>

---

## License

MIT

[Codex]: https://openai.com/codex
[Pi coding agent]: https://pi.dev
