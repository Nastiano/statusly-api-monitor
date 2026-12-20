import { describe, expect, it } from 'vitest'
import { hostProblem, isPublicAddress, urlProblem, validateMonitor, type MonitorInput } from '../../supabase/functions/_shared/rules.ts'

const valid: MonitorInput = { name: 'GitHub API', url: 'https://api.github.com/zen', method: 'GET', expectedStatus: 200, timeoutMs: 8000, intervalMinutes: 5 }

describe('urlProblem', () => {
  it('accepts a public https URL', () => {
    expect(urlProblem('https://api.github.com/zen')).toBeNull()
    expect(urlProblem('  https://example.com:443/health?x=1  ')).toBeNull()
  })
  it('rejects non-https, credentials, odd ports and garbage', () => {
    expect(urlProblem('http://example.com')).toBe('urlHttps')
    expect(urlProblem('ftp://example.com')).toBe('urlHttps')
    expect(urlProblem('https://user:pw@example.com')).toBe('urlCredentials')
    expect(urlProblem('https://example.com:8443')).toBe('urlPort')
    expect(urlProblem('not a url')).toBe('urlInvalid')
    expect(urlProblem('https://example.com/' + 'a'.repeat(2100))).toBe('urlTooLong')
  })
  it('rejects IP addresses, in every spelling', () => {
    for (const url of ['https://127.0.0.1', 'https://169.254.169.254/latest', 'https://[::1]/', 'https://2130706433/', 'https://0x7f.1/', 'https://10.0.0.5']) {
      expect(urlProblem(url), url).toBe('urlHost')
    }
  })
  it('rejects internal names', () => {
    for (const host of ['localhost', 'printer.local', 'db.internal', 'intranet', 'service.localhost', 'nas.home']) {
      expect(hostProblem(host), host).toBe('urlHost')
    }
  })
})

describe('isPublicAddress', () => {
  it('accepts public IPv4 and IPv6', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '2606:4700:4700::1111', '2a00:1450:4001:81b::200e']) {
      expect(isPublicAddress(ip), ip).toBe(true)
    }
  })
  it('rejects private, loopback, link-local and reserved IPv4', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1']) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })
  it('rejects private IPv6 forms, including IPv4-mapped ones', () => {
    for (const ip of ['::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2001:db8::1', '2002:7f00:1::']) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true)
  })
  it('treats unparseable input as not public', () => {
    for (const ip of ['', 'abc', '1.2.3', '1.2.3.4.5', '999.1.1.1', '12345::1']) expect(isPublicAddress(ip), ip).toBe(false)
  })
})

describe('validateMonitor', () => {
  it('accepts a complete monitor', () => {
    expect(validateMonitor(valid)).toEqual({})
  })
  it('reports each invalid field', () => {
    const errors = validateMonitor({ name: '  ', url: 'http://x.com', method: 'POST' as 'GET', expectedStatus: 99, timeoutMs: 500, intervalMinutes: 3 })
    expect(errors).toEqual({ name: 'nameRequired', url: 'urlHttps', method: 'methodInvalid', expectedStatus: 'statusRange', timeoutMs: 'timeoutRange', intervalMinutes: 'intervalInvalid' })
  })
  it('limits name length and numeric ranges', () => {
    expect(validateMonitor({ ...valid, name: 'x'.repeat(61) }).name).toBe('nameTooLong')
    expect(validateMonitor({ ...valid, expectedStatus: 600 }).expectedStatus).toBe('statusRange')
    expect(validateMonitor({ ...valid, expectedStatus: 200.5 }).expectedStatus).toBe('statusRange')
    expect(validateMonitor({ ...valid, timeoutMs: 10_001 }).timeoutMs).toBe('timeoutRange')
  })
})
