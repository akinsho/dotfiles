import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { cruxPages, parseCruxTable, parseGithub } from '../hooks/providers'

const FROM_USER =
  '|ID|Revision|Summary|Approved by|Status|Last touched|\n|---|---|---|---|---|---|\n' +
  '|[CR-316925363][5]|[1][6]|[\\[RufusOrchestrator + 1 other\\] feat\\(qis\\): Add the QIS][5]|__ paulheo|OPEN|6 days ago2026-10-30 15:25:25 PDT|\n' +
  '[5]: /reviews/CR-316925363'
const TO_USER =
  '|Author|ID|Revision|Summary|Approved by|Status|Last touched|\n|---|---|---|---|---|---|---|\n' +
  '|[admj][1]|[CR-319168028][2]|[2][3]|[\\[MShopRufusExperience\\] fix: open links][2]||OPEN|about 15 hours ago2026-11-04 13:07:52 PST|'
const MCP_TEXT =
  JSON.stringify({ content: { status: 'success', content: FROM_USER } }) +
  JSON.stringify({ content: { status: 'success', content: TO_USER } })

const PANE = {
  plugin: 'reviews',
  component: 'Pane',
  requestId: 'reviews',
  props: {
    title: 'Reviews',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('a CRUX dashboard row reads as a review', async () => {
  const [mine = '', waiting = ''] = cruxPages(MCP_TEXT)
  expect(parseCruxTable(mine)).toEqual([
    {
      id: 'CR-316925363',
      title: 'feat(qis): Add the QIS',
      repo: 'RufusOrchestrator + 1 other',
      url: 'https://code.amazon.com/reviews/CR-316925363',
      status: 'OPEN',
      approvedBy: ['paulheo'],
      updated: '6 days ago',
    },
  ])
  expect(parseCruxTable(waiting)[0]?.id).toBe('CR-319168028')
  expect(parseCruxTable(waiting)[0]?.approvedBy).toEqual([])
})

test('a page builder-mcp could not read fails the fetch', async () => {
  const failed = JSON.stringify({ content: { input: 'x', error: 'Max retry attempts (2) exceeded' } })
  expect(() => cruxPages(failed)).toThrow('Max retry attempts')
})

test('a GitHub search result reads as a review', async () => {
  const pr = {
    number: 7,
    title: 'Add a thing',
    url: 'https://github.com/a/b/pull/7',
    updatedAt: '2026-11-05T10:00:00Z',
    isDraft: false,
    reviewDecision: 'APPROVED',
    repository: { nameWithOwner: 'a/b' },
    latestReviews: { nodes: [{ state: 'APPROVED', author: { login: 'sam' } }] },
  }
  const now = Date.parse('2026-11-05T12:00:00Z')
  const lists = parseGithub(
    JSON.stringify({ data: { mine: { nodes: [pr] }, waiting: { nodes: [] } } }),
    now,
  )
  expect(lists.mine[0]).toEqual({
    id: '#7',
    title: 'Add a thing',
    repo: 'a/b',
    url: pr.url,
    status: 'APPROVED',
    approvedBy: ['sam'],
    updated: '2h',
  })
  expect(lists.waiting).toEqual([])
})

test('the crux pane lists both sections', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'reviews' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', () => ({
    value: { content: [{ type: 'text', text: MCP_TEXT }], isError: false },
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Add the QIS/ }))?.text).toBe('feat(qis): Add the QIS')
  expect(await ui.find({ type: 'Text', text: /open links/ })).toBeTruthy()
  await ui.unmount()
})

const BAND = {
  plugin: 'reviews',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

function crux(on: On, answer: string | ((tool: string) => string)) {
  const opened: string[] = []
  const toasts: string[] = []
  const statuses: (string | undefined)[] = []
  on('command.register', () => ({ value: { command: 'reviews' } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.status', (_, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const text = typeof answer === 'string' ? answer : answer(e.tool)
    return { value: { content: [{ type: 'text', text }], isError: false } }
  })

  return { opened, toasts, statuses }
}

test('reviews show as a status and a band, and the pane waits for /reviews', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, MCP_TEXT)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.opened).toEqual([])
  expect(seen.statuses.at(-1)).toBe('1 waiting on you · 1 yours')
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: /1 review waiting on you/ })).toBeTruthy()
  await band.unmount()

  await $.command.run({ command: 'reviews', args: '' })
  expect(seen.opened).toEqual(['reviews'])
})

test('a review waiting on you is toasted once, whichever session saw it first', { options: { provider: 'crux', user: 'akinzo', refreshMinutes: 1 } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on, { toasted: [] })
  const seen = crux(on, MCP_TEXT)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  await clock.advance(60_000)

  expect(seen.toasts).toEqual(['Review waiting on you: fix: open links'])
})

test('a review another session already toasted is not toasted again', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on, { toasted: ['CR-319168028'] })
  const seen = crux(on, MCP_TEXT)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.toasts).toEqual([])
})

test('an empty dashboard clears the status and draws no band', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, '')
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.opened).toEqual([])
  expect(seen.statuses.at(-1)).toBeUndefined()
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: /waiting on you/ })).toBeFalsy()
  await band.unmount()
})

const APPROVED_BY_ME =
  JSON.stringify({ content: { status: 'success', content: FROM_USER } }) +
  JSON.stringify({
    content: { status: 'success', content: TO_USER.replace('|[\\[MShopRufusExperience\\] fix: open links][2]||', '|[\\[MShopRufusExperience\\] fix: open links][2]|__ akinzo|') },
  })

function approvedBy(approvers: string[]) {
  return (tool: string) =>
    tool === 'CodeReviewReadActions'
      ? JSON.stringify({ content: { status: 'success', data: { allApprovals: approvers.map(id => ({ id, type: 'USER' })) } } })
      : APPROVED_BY_ME
}

test('a review approved on its latest revision no longer waits on you', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, approvedBy(['akinzo']))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.statuses.at(-1)).toBe('1 yours')
  expect(seen.toasts).toEqual([])
})

test('a review approved on an earlier revision still waits on you', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, approvedBy([]))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.statuses.at(-1)).toBe('1 waiting on you · 1 yours')
})

function crInfo(status: string, merged: boolean) {
  return (tool: string) =>
    tool === 'CodeReviewReadActions'
      ? JSON.stringify({ content: { status: 'success', data: { id: { cr: 'CR-319168028', revision: 2 }, status, merged } } })
      : MCP_TEXT
}

test('a merged review no longer waits on you, even when the dashboard lists it as open', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, crInfo('OPEN', true))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.statuses.at(-1)).toBe('1 yours')
  expect(seen.toasts).toEqual([])
})

test('a closed review no longer waits on you', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, crInfo('CANCELED', false))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.statuses.at(-1)).toBe('1 yours')
})

test('an open review still waits on you', { options: { provider: 'crux', user: 'akinzo' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const seen = crux(on, crInfo('OPEN', false))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()

  expect(seen.statuses.at(-1)).toBe('1 waiting on you · 1 yours')
})

const TYPED = { text: 'hi', wait: false, origin: { kind: 'composer' } } as const

function counting(on: On, isError = false) {
  const calls = { count: 0 }
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'reviews' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('mcp.call', (_, e) => {
    if (e.tool === 'ReadInternalWebsites') calls.count += 1
    const text = isError ? 'HTTP error! status: 401' : MCP_TEXT
    return { value: { content: [{ type: 'text', text }], isError } }
  })

  return calls
}

test('a session left alone makes no calls', { options: { provider: 'crux', user: 'akinzo', refreshMinutes: 1 } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const calls = counting(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect(calls.count).toBe(1)

  await clock.advance(8 * 60 * 60_000)
  expect(calls.count).toBe(1)
})

test('a prompt fetches once the interval has passed, and only prompts the person sent count', { options: { provider: 'crux', user: 'akinzo', refreshMinutes: 5 } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const calls = counting(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  await clock.advance(60_000)
  await $.prompt.submit(TYPED)
  expect(calls.count).toBe(1)

  await clock.advance(8 * 60 * 60_000)
  await $.prompt.submit({ ...TYPED, origin: { kind: 'plugin', name: 'loop' } })
  await clock.settle()
  expect(calls.count).toBe(1)

  await $.prompt.submit(TYPED)
  await clock.settle()
  expect(calls.count).toBe(2)
})

test('failed fetches back off, then stop until a refresh by hand', { options: { provider: 'crux', user: 'akinzo', refreshMinutes: 1 } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  mock.store(on)
  const calls = counting(on, true)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect(calls.count).toBe(1)

  // After the first failure a prompt waits 2 minutes to fetch, after the second 4.
  for (const minutes of [2, 4]) {
    await clock.advance(minutes * 60_000 - 1)
    await $.prompt.submit(TYPED)
    await clock.settle()
    const before = calls.count
    await clock.advance(1)
    await $.prompt.submit(TYPED)
    await clock.settle()
    expect(calls.count).toBe(before + 1)
  }
  expect(calls.count).toBe(3)

  await clock.advance(24 * 60 * 60_000)
  await $.prompt.submit(TYPED)
  await clock.settle()
  expect(calls.count).toBe(3)

  await $.command.run({ command: 'reviews', args: '' })
  expect(calls.count).toBe(4)
})
