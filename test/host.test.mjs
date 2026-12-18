import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

const API_STATE = '/api/plugins/dsh-skill-visibility/state'
const API_MUTATE = '/api/plugins/dsh-skill-visibility/mutate'

function baseSkills() {
  return [
    {
      name: 'alpha',
      description: 'Alpha helper',
      source: 'user-dsh',
      provider: 'filesystem',
      invocation: { modelInvocable: true, userInvocable: true },
      content: 'Alpha body',
    },
    {
      name: 'beta',
      description: 'Beta helper',
      source: 'user-dsh',
      provider: 'filesystem',
      invocation: { modelInvocable: true, userInvocable: true },
      content: 'Beta body',
    },
  ]
}

/**
 * A small Host-shaped harness around apply(). It does not emulate DSH's
 * registry merging; it exercises this plugin's own decision logic: store
 * writes, JSON routes, per-session provider attachment and shadow candidates.
 */
function harness(options = {}) {
  const liveEmpty = options.liveEmpty === true
  const oldHome = process.env.DSH_HOME
  const oldInstall = process.env.DSH_INSTALL_DIR
  const home = mkdtempSync(join(tmpdir(), 'dsh-sv-host-test-'))
  process.env.DSH_HOME = home
  process.env.DSH_INSTALL_DIR = ''

  const skills = baseSkills()
  const agents = new Map()
  const events = new Map()
  const routes = new Map()
  const disposers = []
  let providerCreations = 0

  const summary = skill => ({
    name: skill.name,
    description: skill.description,
    invocation: skill.invocation,
    source: skill.source,
    provider: skill.provider,
  })

  // The cold-session lookup deliberately returns no providers, reproducing
  // the blank-session case that needs the default-catalog fallback.
  const snapshot = async options => {
    if (options?.scope === 'cold-scope') return { skills: [], complete: true }
    if (liveEmpty && options?.scope === undefined) return { skills: [], complete: true }
    return { skills: skills.map(summary), complete: true }
  }
  const get = async (name, options) => {
    if (options?.scope === 'cold-scope') return undefined
    const skill = skills.find(item => item.name === name)
    return skill === undefined ? undefined : { ...skill, invocation: { ...skill.invocation } }
  }

  const workingDirectory = {
    defaultDirectory: '/workspace',
    get: () => '/workspace',
    host: () => undefined,
  }
  const presets = {
    async acquireScope(id) {
      return {
        key: id ?? 'default-scope',
        async [Symbol.asyncDispose]() {},
      }
    },
    serviceFor: () => undefined,
  }
  const sessionQuery = {
    async observeSession(id) {
      if (id !== 'session-cold') throw new Error('unknown session')
      return {
        projections: { values: { agentPreset: 'cold-scope', workingDirectory: '/workspace' } },
        header: { cwd: '/workspace' },
        [Symbol.dispose]() {},
      }
    },
  }
  const services = new Map([
    ['workingDirectory', workingDirectory],
    ['agentPresets', presets],
    ['sessionQuery', sessionQuery],
  ])

  const ctx = {
    logger: { warn() {} },
    skills: { snapshot, get },
    agents: {
      list: () => [...agents.values()],
      get: id => agents.get(id),
    },
    get: name => services.get(name),
    effect(run) {
      const dispose = run()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
    on(event, handler) {
      events.set(event, handler)
      return () => { events.delete(event) }
    },
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => { routes.delete(route.path) }
      },
    },
  }

  apply(ctx)

  function addAgent(id) {
    const holder = {
      id,
      session: { id },
      providers: [],
      invalidations: 0,
    }
    holder.ctx = {
      inject(_services, callback) {
        callback({
          skills: {
            registerProvider(create) {
              providerCreations += 1
              const provider = create({
                invalidate() { holder.invalidations += 1 },
              })
              holder.providers.push(provider)
              return () => {}
            },
          },
        })
        return { dispose: () => Promise.resolve() }
      },
    }
    agents.set(id, holder)
    events.get('agent/created')({ agent: holder })
    return holder
  }

  async function call(method, url, payload, peer = { principal: { kind: 'owner' } }) {
    const path = new URL(url, 'http://localhost').pathname
    const route = routes.get(path)
    assert.ok(route, `missing route ${path}`)
    const body = payload === undefined ? undefined : JSON.stringify(payload)
    const req = {
      method,
      url,
      headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(body)
      },
    }
    const res = {
      statusCode: 200,
      headers: {},
      body: '',
      writableEnded: false,
      setHeader(key, value) { this.headers[key.toLowerCase()] = value },
      end(chunk) {
        if (chunk !== undefined) this.body += chunk
        this.writableEnded = true
      },
    }
    await route.handler(req, res, peer)
    return { status: res.statusCode, body: res.body.length === 0 ? null : JSON.parse(res.body) }
  }

  async function state(sessionId) {
    const url = sessionId === undefined ? API_STATE : `${API_STATE}?sessionId=${encodeURIComponent(sessionId)}`
    return call('GET', url)
  }

  async function mutate(payload) {
    return call('POST', API_MUTATE, payload)
  }

  async function cleanup() {
    for (const dispose of [...disposers].reverse()) {
      try { await dispose() } catch {}
    }
    agents.clear()
    events.clear()
    routes.clear()
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
    if (oldInstall === undefined) delete process.env.DSH_INSTALL_DIR
    else process.env.DSH_INSTALL_DIR = oldInstall
    rmSync(home, { recursive: true, force: true })
  }

  return { call, state, mutate, addAgent, agents, cleanup, get providerCreations() { return providerCreations } }
}

test('session toggle isolates the model catalog and keeps explicit user invocation', { concurrency: false }, async () => {
  const h = harness()
  try {
    const initial = await h.state()
    assert.equal(initial.status, 200)
    assert.deepEqual(initial.body.value.installed.map(s => s.name), ['alpha', 'beta'])
    assert.deepEqual(initial.body.value.managed, [])

    const managed = await h.mutate({ action: 'set-managed', name: 'alpha', managed: true, defaultOn: true })
    assert.equal(managed.status, 200)
    assert.deepEqual(managed.body.value.managed, [{ name: 'alpha', defaultOn: true }])

    const a = h.addAgent('session-a')
    const b = h.addAgent('session-b')
    assert.equal(h.providerCreations, 2)
    assert.deepEqual(await a.providers[0].list(), [])
    assert.deepEqual(await b.providers[0].list(), [])

    const hiddenA = await h.mutate({ action: 'set-session', sessionId: 'session-a', name: 'alpha', visible: false })
    assert.equal(hiddenA.status, 200)
    assert.equal(hiddenA.body.value.session.choices.alpha, false)
    assert.ok(a.invalidations > 0)
    assert.equal(b.invalidations, 0)

    const shadowA = await a.providers[0].list()
    assert.equal(shadowA.length, 1)
    assert.equal(shadowA[0].name, 'alpha')
    assert.equal(shadowA[0].invocation.modelInvocable, false)
    assert.equal(shadowA[0].invocation.userInvocable, true)
    assert.deepEqual(await b.providers[0].list(), [])

    // Explicit `/alpha` loads the original definition from the enclosing
    // scope, so it continues to work after the model-facing copy is hidden.
    const loaded = await a.providers[0].get(shadowA[0])
    assert.equal(loaded.name, 'alpha')
    assert.equal(loaded.content, 'Alpha body')
    assert.equal(loaded.invocation.userInvocable, true)

    const stateB = await h.state('session-b')
    assert.equal(stateB.body.value.session.choices.alpha, true)
    const stateA = await h.state('session-a')
    assert.equal(stateA.body.value.session.choices.alpha, false)

    const forbidden = await h.call('POST', API_MUTATE, {
      action: 'set-session', sessionId: 'session-b', name: 'alpha', visible: false,
    }, { principal: { kind: 'other' } })
    assert.equal(forbidden.status, 403)
    const stateBAfter = await h.state('session-b')
    assert.equal(stateBAfter.body.value.session.choices.alpha, true)
  } finally {
    await h.cleanup()
  }
})

test('new-session defaults do not rewrite existing sessions; blank sessions fall back to the default catalog', { concurrency: false }, async () => {
  const h = harness()
  try {
    await h.mutate({ action: 'set-managed', name: 'alpha', managed: true, defaultOn: true })
    await h.mutate({ action: 'set-managed', name: 'beta', managed: true, defaultOn: true })
    const first = h.addAgent('session-first')

    const defaultChanged = await h.mutate({ action: 'set-default', name: 'alpha', defaultOn: false })
    assert.equal(defaultChanged.status, 200)
    assert.deepEqual(defaultChanged.body.value.managed, [
      { name: 'alpha', defaultOn: false },
      { name: 'beta', defaultOn: true },
    ])
    const firstState = await h.state('session-first')
    assert.deepEqual(firstState.body.value.session.choices, { alpha: true, beta: true })
    assert.deepEqual(await first.providers[0].list(), [])

    const second = h.addAgent('session-second')
    const secondState = await h.state('session-second')
    assert.deepEqual(secondState.body.value.session.choices, { alpha: false, beta: true })
    const shadow = await second.providers[0].list()
    assert.deepEqual(shadow.map(s => s.name), ['alpha'])

    // A blank session has no live Agent and its own lease exposes no skills in
    // this fixture. The plugin must still list the managed skills from the
    // default composition so its composer picker is usable before the first turn.
    const cold = await h.state('session-cold')
    assert.equal(cold.status, 200)
    assert.deepEqual(cold.body.value.installed.map(s => s.name), ['alpha', 'beta'])
    assert.deepEqual(cold.body.value.session.choices, { alpha: false, beta: true })

    await h.mutate({ action: 'set-managed', name: 'beta', managed: false })
    assert.deepEqual(await second.providers[0].list().then(list => list.map(s => s.name)), ['alpha'])
    const afterRemoval = await h.state('session-second')
    assert.deepEqual(afterRemoval.body.value.session.choices, { alpha: false })
  } finally {
    await h.cleanup()
  }
})

test('the composer still lists managed skills when the live session view exposes no providers', { concurrency: false }, async () => {
  const h = harness({ liveEmpty: true })
  try {
    await h.mutate({ action: 'set-managed', name: 'alpha', managed: true, defaultOn: true })
    h.addAgent('session-live')

    const state = await h.state('session-live')
    assert.equal(state.status, 200)
    assert.deepEqual(state.body.value.installed.map(skill => skill.name), ['alpha', 'beta'])
    assert.equal(state.body.value.session.choices.alpha, true)

    const off = await h.mutate({ action: 'set-session', sessionId: 'session-live', name: 'alpha', visible: false })
    assert.equal(off.status, 200)
    assert.deepEqual(off.body.value.installed.map(skill => skill.name), ['alpha', 'beta'])
    assert.equal(off.body.value.session.choices.alpha, false)

    const shadow = await h.agents.get('session-live').providers[0].list()
    assert.equal(shadow.length, 1)
    assert.equal(shadow[0].name, 'alpha')
    assert.equal(shadow[0].invocation.modelInvocable, false)
  } finally {
    await h.cleanup()
  }
})
