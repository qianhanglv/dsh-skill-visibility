# Skill visibility

Per-session skill visibility for DeepSeek Harness (DSH) 0.3.x.

This plugin adds a **Skills** control to the lower-left tool row of the composer (beside the token-budget control) and a settings page on its bundle page in Plugins.

## What it does

- The **Skills** popover lists only the skills you have made managed by this plugin. A checked skill is visible to the model in this session. An unchecked managed skill is hidden from the **model skill catalog and the `skill` tool**.
- It only controls what the model can discover and call. It never forces the model to load a skill, never edits a `SKILL.md`, and never deletes or disables skill files.
- A skill that allows user invocation remains callable with `/skill-name` when it is unchecked. That explicit invocation is the user's action, not a model choice.
- In the plugin settings page, **Manage** marks the skills that appear in the composer popover and are governed by this plugin. Unchecked skills are untouched.
- For each managed skill, **New-session default** chooses whether it starts **Visible** or **Hidden** in new sessions.
- The settings card also has a **source filter** (all, user-defined, project, built-in, runtime, other) and sorting by name or install time (newest/oldest first). Install time is approximated from the skill file's creation time; skills without a local file path sort last.
- Choices are saved per session. Toggling a skill in session A does not change session B. A session keeps its choices across turns and restarts.
- Turning a skill off takes effect for subsequent model steps/turns. Instructions already loaded into the conversation are not removed retroactively.

## Where to use it

1. Open this bundle's page in **Plugins** and use the **Skill visibility** settings card to select the skills to manage. A newly managed skill defaults to Visible until you change its control.
2. In a conversation, click **Skills** beside the composer tools. Check the skills the model may see in that session and uncheck the rest. The badge shows the number of visible managed skills over the number of managed skills available in that session.
3. Open a different conversation and change its checklist independently.

Changing a new-session default affects sessions created afterwards. Existing sessions keep their materialized choices. The first time a skill becomes managed, its current default is written into every existing session. Removing it from management deletes its per-session records and leaves it completely unmanaged again.

## Data and behavior

- State is stored locally in `$DSH_HOME/dsh-skill-visibility/state.sqlite` (normally `~/.dsh/dsh-skill-visibility/state.sqlite`). It contains only managed skill names, defaults, and per-session booleans.
- The browser talks only to the plugin's owner-only routes on the local DSH web server. It makes no external network requests.
- The UI reads installed skills from DSH's skill registry. The settings page uses the default Agent preset and default working directory. A session popover merges that session's catalog with the default composition so the managed choices stay visible; a session-specific entry wins when both views contain the same name. This list is only for the picker; the model-facing hiding remains scoped to the session.
- Managed records are kept if a skill is temporarily uninstalled. The settings page marks it **Not currently found** so you can unmanage it; reinstalling the skill resumes the existing policy.
- The plugin adds no model tool and no prompt text. It adds a session-local skill provider that shadows hidden names, plus a settings/control surface.

### Scope and limits

- This is a visibility control, not an access-control boundary. The skill files remain on disk; a user can still invoke a user-invocable skill explicitly.
- Already loaded skill instructions stay in the conversation after you hide the skill. The model may still act on them. Use a new session if you need a clean context.
- The settings page uses the default composition. Skills registered only for a special Agent preset or project can be managed there, but their settings row may reflect the default catalog rather than every possible session.
- The change relies on DSH 0.3.x's scoped skill registry. Do not combine it with another plugin that also shadows the same skill names; the winning layer or provider order may make one of them ineffective.

## Compatibility

- DSH `^0.3.0-rc.3` (tested against DSH 0.3.0-rc.3)
- Node.js `>=22.19.0`
- Uses DSH's own `@deepseek-ai/dsh-scope` from the running installation; no DSH package is bundled.

## Install

From npm:

```sh
dsh plugin --profile web add @qianhanglv/dsh-skill-visibility
```

You can also install this directory through DSH's Plugins page, or from a shell with the DSH CLI:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-skill-visibility
```

Then restart the web profile or refresh/reopen the app. On Desktop, the app's Plugins UI is the safer install path for the active profile.

## Development

There is no build step. The client is a plain `window.__ModuleLoader__` module.

```sh
node --check index.js
node --check client.js
node --test test/*.test.mjs
```

See [README.zh-CN.md](README.zh-CN.md) for the Chinese guide.
