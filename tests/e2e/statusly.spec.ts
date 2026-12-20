import { expect, test, type Page } from '@playwright/test'

/** All outbound checks are answered here: the sandbox has no internet and tests must not depend on third parties. */
async function mockNetwork(page: Page, overrides: Record<string, number> = {}) {
  await page.route(/^https:\/\/(?!127\.0\.0\.1)/, async (route) => {
    const url = route.request().url()
    const status = overrides[url] ?? (url.includes('httpbin.org/status/503') ? 503 : 200)
    await route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, body: '' })
  })
}

function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Failed responses of the monitored (mocked) targets are expected, not app errors.
  page.on('console', (message) => message.type() === 'error' && !/status of 503|Failed to load resource/.test(message.text()) && errors.push(message.text()))
  return errors
}

const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

/** Synthetic history written straight into this browser's storage, used only to see the charts populated. */
async function seedHistory(page: Page) {
  await page.goto('./')
  await expect(page.getByTestId('monitor')).toHaveCount(4)
  await page.evaluate(() => {
    const key = 'statusly.data.v1'
    const data = JSON.parse(localStorage.getItem(key)!)
    const now = Date.now()
    const checks: unknown[] = []
    let n = 0
    for (const monitor of data.monitors) {
      for (let i = 288; i >= 0; i--) {
        const at = new Date(now - i * 5 * 60_000).toISOString()
        const failing = monitor.name.startsWith('Failing') || (monitor.name === 'GitHub API' && i >= 30 && i <= 33)
        const latency = 80 + ((i * 37 + monitor.name.length * 13) % 120)
        checks.push(failing
          ? { id: `s${n++}`, monitorId: monitor.id, at, ok: false, status: 503, latencyMs: latency, error: 'unexpected_status' }
          : { id: `s${n++}`, monitorId: monitor.id, at, ok: true, status: 200, latencyMs: latency, error: null })
      }
    }
    data.checks = checks
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
}

test('first load runs real checks against the demo targets and fits the screen', async ({ page }) => {
  const errors = trackErrors(page)
  await mockNetwork(page)
  await page.goto('./')
  await expect(page.getByTestId('monitor')).toHaveCount(4)
  await expect(page.getByTestId('mode')).toContainText('Local mode')
  await expect(page.locator('[data-testid=monitor][data-status=up]')).toHaveCount(3)
  await expect(page.locator('[data-testid=monitor][data-status=degraded]')).toHaveCount(1)
  await expect(page.getByTestId('overall')).toHaveText('1 monitor had a failed check')
  await fits(page)
  expect(errors).toEqual([])
})

test('a populated dashboard and detail page draw their data and fit', async ({ page }) => {
  const errors = trackErrors(page)
  await mockNetwork(page)
  await seedHistory(page)
  await expect(page.getByTestId('overall')).toContainText('is down')
  await expect(page.getByTestId('incidents').getByText('Ongoing')).toBeVisible()
  await fits(page)
  await page.screenshot({ path: `test-results/screens/dashboard-${test.info().project.name}.png`, fullPage: true })
  await page.getByTestId('monitor').getByRole('link', { name: 'GitHub API' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'GitHub API' })).toBeVisible()
  await expect(page.locator('.recharts-area-curve')).toBeVisible()
  await expect(page.getByTestId('checks').locator('tbody tr')).toHaveCount(15)
  await fits(page)
  await page.screenshot({ path: `test-results/screens/detail-${test.info().project.name}.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('add a monitor, reject an internal address, and see it appear', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('./')
  await page.getByRole('button', { name: 'New monitor' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Internal')
  await page.getByRole('textbox', { name: /^URL/ }).fill('https://localhost/health')
  await page.getByRole('button', { name: 'Save monitor' }).click()
  await expect(page.getByRole('alert')).toContainText('public host name')
  await page.getByRole('textbox', { name: /^URL/ }).fill('https://api.example.com/health')
  await page.getByRole('textbox', { name: 'Name' }).fill('Example API')
  await page.getByRole('button', { name: 'Save monitor' }).click()
  await expect(page.getByTestId('monitor')).toHaveCount(5)
  await expect(page.getByRole('heading', { name: 'Example API' })).toBeVisible()
  await fits(page)
})

test('dark theme and Spanish interface keep the page usable', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('./')
  await expect(page.getByTestId('monitor')).toHaveCount(4)
  await page.getByRole('button', { name: /Theme/ }).click() // system -> light
  await page.getByRole('button', { name: /Theme/ }).click() // light -> dark
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'ES', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Chequear todos ahora' })).toBeVisible()
  await fits(page)
  await page.screenshot({ path: `test-results/screens/dark-es-${test.info().project.name}.png`, fullPage: true })
})
