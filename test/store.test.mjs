import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VisibilityStore } from '../store.js'

function open() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-skill-visibility-test-'))
  const file = join(dir, 'state.sqlite')
  return {
    dir,
    file,
    store: new VisibilityStore(file),
    cleanup() {
      try { this.store.close() } catch {}
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('new sessions use the current defaults and later default changes only affect new sessions', () => {
  const fixture = open()
  try {
    const { store } = fixture
    store.setManaged('docx', true, false)
    store.setManaged('office', true, true)

    assert.deepEqual(store.ensureSession('session-a'), { docx: false, office: true })
    assert.deepEqual(store.ensureSession('session-b'), { docx: false, office: true })

    store.setDefault('docx', true)
    assert.deepEqual(store.ensureSession('session-a'), { docx: false, office: true })
    assert.deepEqual(store.ensureSession('session-new'), { docx: true, office: true })
  } finally {
    fixture.cleanup()
  }
})

test('a session toggle is isolated and survives reopening the database', () => {
  const fixture = open()
  try {
    let { store } = fixture
    store.setManaged('skill-a', true, false)
    store.setManaged('skill-b', true, true)
    store.setManaged('skill-c', true, true)

    assert.deepEqual(store.hiddenNames('session-a').sort(), ['skill-a'])
    assert.deepEqual(store.hiddenNames('session-b').sort(), ['skill-a'])

    store.setSessionVisible('session-a', 'skill-b', false)
    assert.deepEqual(store.hiddenNames('session-a').sort(), ['skill-a', 'skill-b'])
    assert.deepEqual(store.hiddenNames('session-b').sort(), ['skill-a'])
    assert.equal(store.effectiveChoices('session-a')['skill-b'], false)
    assert.equal(store.effectiveChoices('session-b')['skill-b'], true)

    store.setSessionVisible('session-a', 'skill-b', true)
    store.setSessionVisible('session-a', 'skill-a', true)
    assert.deepEqual(store.hiddenNames('session-a'), [])
    assert.deepEqual(store.hiddenNames('session-b').sort(), ['skill-a'])

    store.close()
    store = new VisibilityStore(fixture.file)
    fixture.store = store
    assert.deepEqual(store.effectiveChoices('session-a'), { 'skill-a': true, 'skill-b': true, 'skill-c': true })
    assert.deepEqual(store.hiddenNames('session-b').sort(), ['skill-a'])
  } finally {
    fixture.cleanup()
  }
})

test('adding a managed skill seeds existing sessions; removing it releases them', () => {
  const fixture = open()
  try {
    const { store } = fixture
    store.setManaged('first', true, true)
    store.setSessionVisible('session-a', 'first', false)
    assert.deepEqual(store.hiddenNames('session-a'), ['first'])

    store.setManaged('second', true, false)
    assert.deepEqual(store.effectiveChoices('session-a'), { first: false, second: false })
    assert.deepEqual(store.hiddenNames('session-a').sort(), ['first', 'second'])

    store.setManaged('second', false)
    assert.deepEqual(store.hiddenNames('session-a'), ['first'])
    assert.deepEqual(store.ensureSession('session-a'), { first: false })

    store.setManaged('second', true, true)
    assert.deepEqual(store.ensureSession('session-a'), { first: false, second: true })
  } finally {
    fixture.cleanup()
  }
})

test('bad ids and names are refused', () => {
  const fixture = open()
  try {
    const { store } = fixture
    assert.throws(() => store.ensureSession(''), /Invalid session id/)
    assert.throws(() => store.setManaged('Not A Skill', true, true), /Invalid skill name/)
    assert.throws(() => store.setDefault('not-managed', true), /not managed/i)
    store.setManaged('managed', true, true)
    assert.throws(() => store.setSessionVisible('session-a', 'other', false), /not managed/i)
  } finally {
    fixture.cleanup()
  }
})
