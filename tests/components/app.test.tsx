import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { LocalRepository, type Request } from '../../src/lib/repository.ts'
import { Root } from '../../src/Root.tsx'

let status: Record<string, number>
let fail: Set<string>
const request: Request = async (url) => {
  if (fail.has(url)) throw new TypeError('Failed to fetch')
  return { status: status[url] ?? 200 }
}

beforeEach(() => {
  status = {}
  fail = new Set()
  window.location.hash = ''
})

function setup(now = () => Date.now()) {
  const repo = new LocalRepository(localStorage, request, now)
  render(<Root repo={repo} client={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />)
  return { repo, user: userEvent.setup() }
}

const card = (name: string) => within(screen.getByRole('heading', { name }).closest('li') as HTMLElement)

describe('Statusly dashboard', () => {
  it('shows the demo monitors and runs their first checks in local mode', async () => {
    setup()
    expect(await screen.findAllByTestId('monitor')).toHaveLength(4)
    expect(screen.getByTestId('mode').textContent).toMatch(/Local mode/)
    await waitFor(() => expect(screen.getAllByText('Up')).toHaveLength(4))
    expect(screen.getByTestId('overall').textContent).toBe('All systems operational')
  })

  it('shows a failing monitor and its status word, not only a colour', async () => {
    status['https://httpbin.org/status/503'] = 503
    setup()
    await screen.findAllByTestId('monitor')
    await waitFor(() => expect(card('Failing on purpose (demo)').getByText('Failed check')).toBeTruthy())
    expect(screen.getByTestId('overall').textContent).toBe('1 monitor had a failed check')
  })

  it('goes Down after two failed checks and lists an ongoing incident', async () => {
    let clock = Date.parse('2026-12-20T12:00:00Z')
    status['https://httpbin.org/status/503'] = 503
    const { user } = setup(() => clock)
    await screen.findAllByTestId('monitor')
    await waitFor(() => expect(card('Failing on purpose (demo)').getByText('Failed check')).toBeTruthy())
    clock += 31_000
    await user.click(screen.getByRole('button', { name: 'Check all now' }))
    await waitFor(() => expect(card('Failing on purpose (demo)').getByText('Down')).toBeTruthy())
    expect(screen.getByTestId('overall').textContent).toBe('1 monitor is down')
    const incidents = within(screen.getByTestId('incidents'))
    expect(incidents.getByText('Ongoing')).toBeTruthy()
    expect(incidents.getByText('2 failed checks in a row')).toBeTruthy()
  })

  it('adds a monitor after validating the address', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'New monitor' }))
    await user.type(screen.getByLabelText('Name'), 'My API')
    const url = screen.getByRole('textbox', { name: /^URL/ })
    await user.clear(url)
    await user.type(url, 'http://127.0.0.1/admin')
    await user.click(screen.getByRole('button', { name: 'Save monitor' }))
    expect(screen.getByText('Only https addresses can be monitored.')).toBeTruthy()
    await user.clear(url)
    await user.type(url, 'https://10.0.0.5/')
    expect(screen.getByText('Use a public host name, not an IP address or an internal host.')).toBeTruthy()
    await user.clear(url)
    await user.type(url, 'https://api.example.com/health')
    await user.click(screen.getByRole('button', { name: 'Save monitor' }))
    await waitFor(() => expect(screen.getAllByTestId('monitor')).toHaveLength(5))
    expect(screen.getByRole('heading', { name: 'My API' })).toBeTruthy()
  })

  it('disables "New monitor" at the limit of 8', async () => {
    const { repo } = setup()
    await screen.findAllByTestId('monitor')
    for (let i = 0; i < 4; i++) await repo.saveMonitor({ name: `Extra ${i}`, url: 'https://example.com/' + i, method: 'GET', expectedStatus: 200, timeoutMs: 2000, intervalMinutes: 5 })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Check all now' }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'New monitor' }) as HTMLButtonElement).disabled).toBe(true), { timeout: 4000 })
  })

  it('opens a monitor, pauses it, and deletes it after confirmation', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('link', { name: 'JSONPlaceholder' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'JSONPlaceholder' })).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('checks')).toBeTruthy())
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy())
    expect(screen.getByText('Paused')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const buttons = await screen.findAllByRole('button', { name: 'Delete' })
    await user.click(buttons[buttons.length - 1])
    await waitFor(() => expect(screen.getByText('This monitor does not exist (it may have been deleted).')).toBeTruthy())
  })

  it('explains a browser-side network failure honestly', async () => {
    fail.add('https://api.github.com/zen')
    const { user } = setup()
    await user.click(await screen.findByRole('link', { name: 'GitHub API' }))
    expect(await screen.findByText('Could not reach it from this browser (offline, blocked by CORS, or down)')).toBeTruthy()
  })

  it('switches language and keeps the choice', async () => {
    const { user } = setup()
    await screen.findAllByTestId('monitor')
    await user.click(screen.getByRole('button', { name: 'ES' }))
    expect(await screen.findByText('Chequear todos ahora')).toBeTruthy()
    expect(localStorage.getItem('statusly.lang')).toBe('es')
    expect(document.documentElement.lang).toBe('es')
  })

  it('resets the demo to its four monitors with an empty history', async () => {
    const { user, repo } = setup()
    await screen.findAllByTestId('monitor')
    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    await waitFor(async () => expect((await repo.monitors()).length).toBe(4))
  })
})
