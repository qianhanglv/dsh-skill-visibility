/**
 * Host half of DSH Skill Visibility.
 *
 * The plugin owns one small, per-Agent skill provider layer. For every managed
 * skill that is unchecked in a session, it publishes a shadow candidate with
 * modelInvocable: false. The nearest layer wins the skill name, so the model
 * catalog and the `skill` tool no longer receive that skill, without changing
 * any file on disk.
 *
 * A user's explicit `/skill-name` invocation is preserved: the shadow candidate
 * keeps the original userInvocable flag and its get() loads the real definition
 * from the enclosing scope. Thus the plugin changes what the model can discover
 * and call on its own, not what the user may explicitly invoke.
 */

import { createRequire } from 'node:module'
import { statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { VisibilityStore, isSessionId, isSkillName } from './store.js'

export const name = 'skill-visibility'

/** Hard dependencies: without these services this Web plugin cannot do its job. */
export const inject = ['skills', 'agents', 'webServer']

const PROVIDER_NAME = 'skill-visibility'
const API_STATE = '/api/plugins/dsh-skill-visibility/state'
const API_MUTATE = '/api/plugins/dsh-skill-visibility/mutate'
const BODY_LIMIT = 16 * 1024

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function warn(ctx, message, error) {
  try {
    const logger = ctx.logger
    const sink = logger?.warn ?? console.warn
    const detail = error === undefined ? '' : `: ${messageOf(error)}`
    sink.call(logger ?? console, `[skill-visibility] ${message}${detail}`)
  } catch {
    // Logging must never take the plugin down.
  }
}

function dataHome() {
  const configured = (process.env.DSH_HOME ?? '').trim()
  return configured.length > 0 ? resolve(configured) : join(homedir(), '.dsh')
}

/** Approximate install time from the local skill instruction file, when available. */
function installedTimestamp(skillPath) {
  if (typeof skillPath !== 'string' || skillPath.length === 0) return null
  try {
    const stat = statSync(skillPath)
    for (const value of [stat.birthtimeMs, stat.ctimeMs, stat.mtimeMs]) {
      if (Number.isFinite(value) && value > 0) return value
    }
  } catch {
    // Bundled/runtime skills may have no local file. They sort last.
  }
  return null
}

/**
 * Resolve @deepseek-ai/dsh-scope from the running installation. The package is
 * supplied by DSH, not installed into this bundle; using its install anchor
 * avoids a copy and keeps the scope table identical to the Host's.
 */
function loadScopeParentOf(ctx) {
  const anchor = (process.env.DSH_INSTALL_DIR ?? '').trim()
  if (anchor.length > 0) {
    try {
      const mod = createRequire(join(anchor, 'package.json'))('@deepseek-ai/dsh-scope')
      if (typeof mod.scopeParentOf === 'function') return mod.scopeParentOf
    } catch (error) {
      warn(ctx, 'could not load @deepseek-ai/dsh-scope from the DSH installation', error)
    }
  }
  try {
    const mod = createRequire(import.meta.url)('@deepseek-ai/dsh-scope')
    if (typeof mod.scopeParentOf === 'function') return mod.scopeParentOf
  } catch (error) {
    warn(ctx, 'could not load @deepseek-ai/dsh-scope; discovery will use the global layer only', error)
  }
  return () => undefined
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += bytes.length
    if (total > BODY_LIMIT) {
      const error = new Error('request body is too large')
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    chunks.push(bytes)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim().length === 0) return null
  return JSON.parse(text)
}

export function apply(ctx) {
  const store = new VisibilityStore(join(dataHome(), 'dsh-skill-visibility', 'state.sqlite'))
  const scopeParentOf = loadScopeParentOf(ctx)

  const attachments = new Map() // Agent -> { sessionId, fiber, control }
  let disposed = false

  function safeParent(agent) {
    try {
      return scopeParentOf(agent)
    } catch {
      return undefined
    }
  }

  /** The lookup options that see the skill catalog underneath this Agent's layer. */
  function rawLookup(agent) {
    const lookup = {}
    try {
      const wd = ctx.get('workingDirectory')
      if (wd !== undefined) {
        const selected = wd.host(agent.session)
        if (selected !== undefined) {
          lookup.cwd = selected.cwd
          lookup.host = selected.id
        } else {
          const cwd = wd.get(agent.session)
          if (typeof cwd === 'string' && cwd.length > 0) lookup.cwd = cwd
        }
      }
    } catch {
      // The registry can still discover global skills without cwd.
    }
    const parent = safeParent(agent)
    if (parent !== undefined) lookup.scope = parent
    return lookup
  }

  /**
   * A shadow provider for one Agent. Lower rank wins within a layer (-1 vs the
   * filesystem providers' 100-600), and a nearer layer wins across layers.
   */
  function providerFor(agent, sessionId) {
    return {
      name: PROVIDER_NAME,
      async list() {
        const hidden = store.hiddenNames(sessionId).filter(isSkillName)
        if (hidden.length === 0) return []

        // The shadow must keep the original user-invocation policy so the
        // user's explicit `/name` gesture continues to work. Discovery of the
        // original catalog is best-effort; if it fails we hide both surfaces.
        const original = new Map()
        try {
          const snapshot = await ctx.skills.snapshot(rawLookup(agent))
          for (const skill of snapshot.skills) original.set(skill.name, skill)
        } catch (error) {
          warn(ctx, `could not read the underlying skill catalog for ${sessionId}`, error)
        }

        return hidden.map(skillName => {
          const source = original.get(skillName)
          return {
            name: skillName,
            provider: PROVIDER_NAME,
            description: source?.description ?? 'Hidden from the model for this session.',
            ...(typeof source?.whenToUse === 'string' ? { whenToUse: source.whenToUse } : {}),
            source: 'runtime',
            rank: -1,
            locator: skillName,
            invocation: {
              modelInvocable: false,
              userInvocable: source?.invocation?.userInvocable === true,
            },
          }
        })
      },

      async get(candidate) {
        const skillName = candidate?.name ?? candidate?.locator
        if (!isSkillName(skillName)) return undefined
        try {
          // Load the real body from the enclosing scope, never a copy stored
          // in this plugin. The returned original userInvocable policy is what
          // the explicit slash invocation checks.
          const original = await ctx.skills.get(skillName, rawLookup(agent))
          if (original === undefined) return undefined
          return {
            ...original,
            invocation: {
              modelInvocable: original.invocation?.modelInvocable === true,
              userInvocable: original.invocation?.userInvocable === true,
            },
          }
        } catch (error) {
          warn(ctx, `could not load the underlying definition of ${skillName}`, error)
          return undefined
        }
      },
    }
  }

  function attachAgent(agent) {
    if (agent === undefined || agent === null || agent.session === undefined) return
    if (attachments.has(agent)) return
    const sessionId = String(agent.session.id ?? '')
    if (!isSessionId(sessionId)) return

    // A session's first live moment gets a materialized copy of the current
    // defaults. Later default changes intentionally do not modify that row.
    store.ensureSession(sessionId)

    const holder = { sessionId, fiber: undefined, control: undefined }
    attachments.set(agent, holder)
    try {
      holder.fiber = agent.ctx.inject(['skills'], (scoped) => {
        scoped.skills.registerProvider((given) => {
          holder.control = given
          return providerFor(agent, sessionId)
        })
      })
    } catch (error) {
      attachments.delete(agent)
      throw error
    }
  }

  function invalidateAgents(sessionId) {
    for (const holder of attachments.values()) {
      if (sessionId !== undefined && holder.sessionId !== sessionId) continue
      try {
        holder.control?.invalidate?.()
      } catch (error) {
        warn(ctx, `could not invalidate the skill catalog for ${holder.sessionId}`, error)
      }
    }
  }

  function detachAgent(agent) {
    const holder = attachments.get(agent)
    if (holder === undefined) return
    attachments.delete(agent)
    try {
      const closing = holder.fiber?.dispose?.()
      if (closing !== undefined && typeof closing.catch === 'function') {
        closing.catch(error => warn(ctx, 'could not dispose a per-session skill provider', error))
      }
    } catch (error) {
      warn(ctx, 'could not dispose a per-session skill provider', error)
    }
  }

  function disposeAll() {
    if (disposed) return
    disposed = true
    for (const agent of [...attachments.keys()]) detachAgent(agent)
    store.close()
  }

  ctx.effect(() => disposeAll, 'skill-visibility cleanup')

  /**
   * Discover installed skills for one session, or for the default composition
   * when sessionId is absent (the plugin settings page). For a live Agent we
   * read below its own layer so our shadow candidates are not part of the list.
   */
  async function readCatalog(sessionId) {
    const presets = ctx.get('agentPresets')
    const wd = ctx.get('workingDirectory')
    const query = ctx.get('sessionQuery')
    const live = sessionId === undefined ? undefined : ctx.agents.get(sessionId)

    let observation
    if (sessionId !== undefined && live === undefined && query !== undefined && typeof query.observeSession === 'function') {
      try {
        observation = await query.observeSession(sessionId, {})
      } catch {
        // A cold or unknown session falls through to the default composition.
      }
    }

    let lease
    try {
      let scope
      if (live !== undefined) {
        scope = safeParent(live)
      } else if (presets !== undefined && typeof presets.acquireScope === 'function') {
        try {
          const presetId = observation?.projections?.values?.agentPreset
          lease = await presets.acquireScope(presetId)
          scope = lease?.key
        } catch (error) {
          warn(ctx, 'could not acquire the default Agent preset for skill discovery', error)
        }
      }

      let cwd
      let host
      if (live !== undefined) {
        const selected = wd?.host?.(live.session)
        if (selected !== undefined) {
          cwd = selected.cwd
          host = selected.id
        } else {
          cwd = wd?.get?.(live.session) ?? wd?.defaultDirectory
        }
      } else {
        cwd = observation?.projections?.values?.workingDirectory
          ?? observation?.header?.cwd
          ?? wd?.defaultDirectory
      }

      const registry = (live !== undefined && presets !== undefined && typeof presets.serviceFor === 'function'
        ? presets.serviceFor(live, 'skills')
        : undefined) ?? ctx.skills
      const options = {}
      if (scope !== undefined) options.scope = scope
      if (typeof cwd === 'string' && cwd.length > 0) options.cwd = cwd
      if (typeof host === 'string' && host.length > 0) options.host = host
      const snapshot = await registry.snapshot(options)

      return {
        skills: snapshot.skills
          .filter(skill => skill.provider !== PROVIDER_NAME)
          .map(skill => ({
            name: skill.name,
            description: skill.description,
            ...(typeof skill.whenToUse === 'string' ? { whenToUse: skill.whenToUse } : {}),
            source: String(skill.source ?? ''),
            provider: String(skill.provider ?? ''),
            modelInvocable: skill.invocation?.modelInvocable === true,
            userInvocable: skill.invocation?.userInvocable === true,
            installedAt: host === undefined ? installedTimestamp(skill.path) : null,
          }))
          .sort((left, right) => left.name.localeCompare(right.name)),
        complete: snapshot.complete === true,
        live: live !== undefined,
        error: undefined,
      }
    } finally {
      if (lease !== undefined) {
        try {
          if (typeof lease[Symbol.asyncDispose] === 'function') await lease[Symbol.asyncDispose]()
          else if (typeof lease[Symbol.dispose] === 'function') lease[Symbol.dispose]()
        } catch (error) {
          warn(ctx, 'could not release the preset scope lease', error)
        }
      }
      if (observation !== undefined) {
        try {
          if (typeof observation[Symbol.dispose] === 'function') observation[Symbol.dispose]()
          else if (typeof observation.dispose === 'function') await observation.dispose()
        } catch (error) {
          warn(ctx, 'could not dispose the session observation', error)
        }
      }
    }
  }

  async function statePayload(sessionId) {
    let catalog = await readCatalog(sessionId)
    // The per-session registry view can omit filesystem providers (observed
    // for both cold and live sessions, depending on how the preset scope is
    // resolved). The plugin's enforcement does not depend on this list, so
    // always merge the default composition for the picker's available names.
    // Session-specific entries win when both views contain the same name.
    if (sessionId !== undefined) {
      try {
        const fallback = await readCatalog(undefined)
        if (fallback.skills.length > 0) {
          const byName = new Map(fallback.skills.map(skill => [skill.name, skill]))
          for (const skill of catalog.skills) byName.set(skill.name, skill)
          catalog = {
            ...catalog,
            skills: [...byName.values()].sort((left, right) => left.name.localeCompare(right.name)),
            complete: catalog.complete && fallback.complete,
          }
        }
      } catch (error) {
        warn(ctx, 'could not merge the default skill catalog into the session view', error)
      }
    }
    const managed = store.getManaged()
    let session = null
    if (sessionId !== undefined) {
      const choices = store.ensureSession(sessionId)
      session = { id: sessionId, live: catalog.live, choices }
    }
    return {
      installed: catalog.skills,
      managed,
      session,
      complete: catalog.complete,
      version: 1,
    }
  }

  function isOwner(peer) {
    return peer?.principal?.kind === 'owner'
  }

  async function sendFreshState(res, sessionId) {
    try {
      sendJson(res, 200, { ok: true, value: await statePayload(sessionId) })
    } catch (error) {
      // The mutation already succeeded; tell the client to refresh rather than
      // reporting that the write failed.
      sendJson(res, 200, { ok: true, value: null, warning: messageOf(error) })
    }
  }

  async function handleState(req, res, peer) {
    if (!isOwner(peer)) {
      sendJson(res, 403, { ok: false, code: 'forbidden', message: 'Only the local owner can read skill visibility.' })
      return
    }
    if (req.method !== 'GET') {
      res.setHeader('allow', 'GET')
      sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: 'Use GET.' })
      return
    }
    let sessionId
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const raw = url.searchParams.get('sessionId')
      if (raw !== null) {
        if (!isSessionId(raw)) throw Object.assign(new Error('Invalid session id'), { code: 'BAD_REQUEST' })
        sessionId = raw
      }
      sendJson(res, 200, { ok: true, value: await statePayload(sessionId) })
    } catch (error) {
      const code = error?.code === 'BAD_REQUEST' ? 'bad-request' : 'state-failed'
      sendJson(res, error?.code === 'BAD_REQUEST' ? 400 : 500, { ok: false, code, message: messageOf(error) })
    }
  }

  async function handleMutate(req, res, peer) {
    if (!isOwner(peer)) {
      sendJson(res, 403, { ok: false, code: 'forbidden', message: 'Only the local owner can change skill visibility.' })
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST')
      sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: 'Use POST.' })
      return
    }
    const mediaType = String(req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase()
    if (mediaType !== 'application/json') {
      sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'Use application/json.' })
      return
    }

    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      sendJson(res, error?.code === 'BODY_TOO_LARGE' ? 413 : 400, {
        ok: false,
        code: error?.code === 'BODY_TOO_LARGE' ? 'body-too-large' : 'bad-request',
        message: messageOf(error),
      })
      return
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { ok: false, code: 'bad-request', message: 'A JSON object is required.' })
      return
    }

    try {
      switch (body.action) {
        case 'set-session': {
          if (!isSessionId(body.sessionId)) throw Object.assign(new Error('Invalid session id'), { code: 'BAD_REQUEST' })
          if (!isSkillName(body.name)) throw Object.assign(new Error('Invalid skill name'), { code: 'BAD_REQUEST' })
          if (typeof body.visible !== 'boolean') throw Object.assign(new Error('visible must be a boolean'), { code: 'BAD_REQUEST' })
          store.ensureSession(body.sessionId)
          store.setSessionVisible(body.sessionId, body.name, body.visible)
          invalidateAgents(body.sessionId)
          await sendFreshState(res, body.sessionId)
          return
        }
        case 'set-managed': {
          if (!isSkillName(body.name)) throw Object.assign(new Error('Invalid skill name'), { code: 'BAD_REQUEST' })
          if (typeof body.managed !== 'boolean') throw Object.assign(new Error('managed must be a boolean'), { code: 'BAD_REQUEST' })
          if (body.defaultOn !== undefined && typeof body.defaultOn !== 'boolean') {
            throw Object.assign(new Error('defaultOn must be a boolean'), { code: 'BAD_REQUEST' })
          }
          store.setManaged(body.name, body.managed, body.defaultOn)
          invalidateAgents()
          await sendFreshState(res, undefined)
          return
        }
        case 'set-default': {
          if (!isSkillName(body.name)) throw Object.assign(new Error('Invalid skill name'), { code: 'BAD_REQUEST' })
          if (typeof body.defaultOn !== 'boolean') throw Object.assign(new Error('defaultOn must be a boolean'), { code: 'BAD_REQUEST' })
          store.setDefault(body.name, body.defaultOn)
          await sendFreshState(res, undefined)
          return
        }
        default:
          sendJson(res, 400, { ok: false, code: 'bad-request', message: 'Unknown action.' })
      }
    } catch (error) {
      const bad = error?.code === 'BAD_REQUEST' || error?.code === 'NOT_MANAGED'
      sendJson(res, bad ? 400 : 500, {
        ok: false,
        code: bad ? 'bad-request' : 'mutation-failed',
        message: messageOf(error),
      })
    }
  }

  ctx.effect(() => {
    const disposeState = ctx.webServer.register({
      kind: 'exact',
      path: API_STATE,
      auth: 'required',
      handler: handleState,
    })
    const disposeMutate = ctx.webServer.register({
      kind: 'exact',
      path: API_MUTATE,
      auth: 'required',
      handler: handleMutate,
    })
    return () => {
      disposeState()
      disposeMutate()
    }
  }, 'skill-visibility API routes')

  ctx.on('agent/created', ({ agent }) => {
    try {
      attachAgent(agent)
    } catch (error) {
      warn(ctx, 'could not attach the per-session skill provider', error)
    }
  }, { global: true })

  ctx.on('agent/disposed', ({ agent }) => {
    detachAgent(agent)
  }, { global: true })

  // Agents that were already live when this plugin mounted do not emit
  // agent/created again. Attach them synchronously before the next step.
  for (const agent of ctx.agents.list()) {
    try {
      attachAgent(agent)
    } catch (error) {
      warn(ctx, 'could not attach the per-session skill provider to a live Agent', error)
    }
  }
}
