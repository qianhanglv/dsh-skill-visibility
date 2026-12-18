/**
 * Durable policy for DSH Skill Visibility.
 *
 * One SQLite file owns three things:
 *   - which installed skills this plugin manages, and their new-session default;
 *   - each session's materialized visibility choices;
 *   - nothing else. Skill files and their frontmatter are never touched.
 *
 * Session rows store a full map of managed skill names. Once a session row
 * exists, changing a "new session default" does not rewrite that row.
 */

import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** DSH's public skill-name grammar (also mirrored by @deepseek-ai/dsh-skill). */
export const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isSkillName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && SKILL_NAME_RE.test(value)
}

export function isSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value)
}

function fail(message, code = 'BAD_REQUEST') {
  const error = new Error(message)
  error.code = code
  throw error
}

function parseChoices(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const choices = {}
  for (const [name, value] of Object.entries(parsed)) {
    if (isSkillName(name) && typeof value === 'boolean') choices[name] = value
  }
  return choices
}

export class VisibilityStore {
  constructor(file) {
    this.file = file
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(file)
    try {
      chmodSync(file, 0o600)
    } catch {
      // Best-effort only; the directory is still private.
    }
    this.closed = false
    this.db.exec(`
      PRAGMA busy_timeout = 1000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS managed (
        name TEXT PRIMARY KEY,
        default_on INTEGER NOT NULL CHECK (default_on IN (0, 1))
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        session_id TEXT PRIMARY KEY,
        choices TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version = 1;
    `)
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.db.close()
  }

  tx(run) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        // Preserve the original failure.
      }
      throw error
    }
  }

  /** @returns {Array<{name: string, defaultOn: boolean}>} */
  getManaged() {
    return this.db.prepare('SELECT name, default_on FROM managed ORDER BY name').all()
      .map(row => ({ name: row.name, defaultOn: row.default_on === 1 }))
  }

  _sessionRows() {
    return this.db.prepare('SELECT session_id, choices FROM sessions ORDER BY session_id').all()
      .map(row => ({ sessionId: row.session_id, choices: parseChoices(row.choices) }))
  }

  _updateSession(row) {
    this.db.prepare('UPDATE sessions SET choices = ? WHERE session_id = ?')
      .run(JSON.stringify(row.choices), row.sessionId)
  }

  /**
   * Ensure a session has a complete materialized map of the currently managed
   * skills. A brand-new session copies the current defaults; an existing row
   * keeps its own choices and only gains keys added since it was written.
   */
  ensureSession(sessionId) {
    if (!isSessionId(sessionId)) fail('Invalid session id')
    const managed = this.getManaged()
    const stored = this.db.prepare('SELECT choices FROM sessions WHERE session_id = ?').get(sessionId)
    const previous = stored === undefined ? {} : parseChoices(stored.choices)
    const next = {}
    let changed = stored === undefined
    const managedNames = new Set()
    for (const item of managed) {
      managedNames.add(item.name)
      if (typeof previous[item.name] === 'boolean') next[item.name] = previous[item.name]
      else {
        next[item.name] = item.defaultOn
        changed = true
      }
    }
    for (const name of Object.keys(previous)) {
      if (!managedNames.has(name)) changed = true
    }
    if (changed) {
      this.db.prepare('INSERT INTO sessions (session_id, choices) VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET choices = excluded.choices')
        .run(sessionId, JSON.stringify(next))
    }
    return next
  }

  /** Read a session's choices without writing; missing keys follow the default. */
  effectiveChoices(sessionId) {
    if (!isSessionId(sessionId)) fail('Invalid session id')
    const stored = this.db.prepare('SELECT choices FROM sessions WHERE session_id = ?').get(sessionId)
    const previous = stored === undefined ? {} : parseChoices(stored.choices)
    const next = {}
    for (const item of this.getManaged()) {
      next[item.name] = typeof previous[item.name] === 'boolean' ? previous[item.name] : item.defaultOn
    }
    return next
  }

  /** Managed skills hidden from the model in exactly this session. */
  hiddenNames(sessionId) {
    const choices = this.effectiveChoices(sessionId)
    return this.getManaged().filter(item => choices[item.name] === false).map(item => item.name)
  }

  /**
   * Add/remove a skill from the managed set. Adding materializes the given
   * default into every existing session row; removal drops those keys there.
   */
  setManaged(name, managed, defaultOn) {
    if (!isSkillName(name)) fail('Invalid skill name')
    if (typeof managed !== 'boolean') fail('managed must be a boolean')
    if (defaultOn !== undefined && typeof defaultOn !== 'boolean') fail('defaultOn must be a boolean')
    return this.tx(() => {
      const rows = this._sessionRows()
      if (managed) {
        const previous = this.db.prepare('SELECT default_on FROM managed WHERE name = ?').get(name)
        const fallback = previous === undefined ? true : previous.default_on === 1
        const chosen = defaultOn === undefined ? fallback : defaultOn
        this.db.prepare('INSERT INTO managed (name, default_on) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET default_on = excluded.default_on')
          .run(name, chosen ? 1 : 0)
        for (const row of rows) {
          if (typeof row.choices[name] !== 'boolean') {
            row.choices[name] = chosen
            this._updateSession(row)
          }
        }
        return { name, managed: true, defaultOn: chosen }
      }
      this.db.prepare('DELETE FROM managed WHERE name = ?').run(name)
      for (const row of rows) {
        if (Object.prototype.hasOwnProperty.call(row.choices, name)) {
          delete row.choices[name]
          this._updateSession(row)
        }
      }
      return { name, managed: false }
    })
  }

  /**
   * Change the default for future sessions. Existing session rows are left
   * untouched by design: their choices are stable until the user toggles them.
   */
  setDefault(name, defaultOn) {
    if (!isSkillName(name)) fail('Invalid skill name')
    if (typeof defaultOn !== 'boolean') fail('defaultOn must be a boolean')
    const result = this.db.prepare('UPDATE managed SET default_on = ? WHERE name = ?').run(defaultOn ? 1 : 0, name)
    if (result.changes === 0) fail('Skill is not managed', 'NOT_MANAGED')
  }

  /** Toggle one managed skill in one session, without touching any other session. */
  setSessionVisible(sessionId, name, visible) {
    if (!isSessionId(sessionId)) fail('Invalid session id')
    if (!isSkillName(name)) fail('Invalid skill name')
    if (typeof visible !== 'boolean') fail('visible must be a boolean')
    const choices = this.ensureSession(sessionId)
    if (!Object.prototype.hasOwnProperty.call(choices, name)) fail('Skill is not managed', 'NOT_MANAGED')
    if (choices[name] === visible) return choices
    choices[name] = visible
    this.db.prepare('UPDATE sessions SET choices = ? WHERE session_id = ?')
      .run(JSON.stringify(choices), sessionId)
    return choices
  }
}
