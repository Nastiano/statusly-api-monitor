import type { Monitor } from './types.ts'

/** Demo monitors for local mode. Real public APIs that answer browser requests; the history starts empty and grows with real checks. */
export const DEMO_MONITORS: Array<Pick<Monitor, 'name' | 'url' | 'method' | 'expectedStatus' | 'timeoutMs' | 'intervalMinutes'>> = [
  { name: 'GitHub API', url: 'https://api.github.com/zen', method: 'GET', expectedStatus: 200, timeoutMs: 8000, intervalMinutes: 5 },
  { name: 'GitHub Status', url: 'https://www.githubstatus.com/api/v2/status.json', method: 'GET', expectedStatus: 200, timeoutMs: 8000, intervalMinutes: 5 },
  { name: 'JSONPlaceholder', url: 'https://jsonplaceholder.typicode.com/todos/1', method: 'GET', expectedStatus: 200, timeoutMs: 8000, intervalMinutes: 5 },
  { name: 'Failing on purpose (demo)', url: 'https://httpbin.org/status/503', method: 'GET', expectedStatus: 200, timeoutMs: 8000, intervalMinutes: 5 },
]
