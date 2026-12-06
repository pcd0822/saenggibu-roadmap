// 설치 파일 실행 다시 시도(윈도가 막 받은 exe 를 붙잡아 EBUSY 가 나는 경우)
import { describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import type { ChildProcess } from 'node:child_process'
import { launchWithRetry, sha256File } from '../src/main/launch'

const err = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`spawn ${code}`), { code })

/** 처음 n번은 code 로 실패하는 가짜 실행. how: 'throw'(바로 던짐) | 'event'(error 이벤트) */
function fakeSpawn(failures: number, code: string, how: 'throw' | 'event' = 'throw') {
  let calls = 0
  const fn = (): ChildProcess => {
    calls++
    const child = Object.assign(new EventEmitter(), { unref: () => undefined }) as unknown as ChildProcess
    if (calls <= failures) {
      if (how === 'throw') throw err(code)
      setTimeout(() => child.emit('error', err(code)), 0)
    } else setTimeout(() => child.emit('spawn'), 0)
    return child
  }
  return { fn, calls: () => calls }
}

describe('설치 파일 실행', () => {
  it('EBUSY 로 막히면 다시 해 보고 열리면 끝낸다', async () => {
    const s = fakeSpawn(3, 'EBUSY')
    await expect(launchWithRetry('a.exe', { spawnFn: s.fn, delayMs: 1 })).resolves.toBe('spawn')
    expect(s.calls()).toBe(4)
  })
  it('error 이벤트로 오는 EPERM 도 다시 해 본다', async () => {
    const s = fakeSpawn(2, 'EPERM', 'event')
    await expect(launchWithRetry('a.exe', { spawnFn: s.fn, delayMs: 1 })).resolves.toBe('spawn')
    expect(s.calls()).toBe(3)
  })
  it('끝내 막히면 탐색기 방식으로 연다', async () => {
    const s = fakeSpawn(99, 'EBUSY')
    let opened = ''
    const r = await launchWithRetry('a.exe', { spawnFn: s.fn, tries: 4, delayMs: 1, fallback: async (f) => ((opened = f), '') })
    expect(r).toBe('fallback')
    expect(s.calls()).toBe(4)
    expect(opened).toBe('a.exe')
  })
  it('탐색기 방식도 실패하면 원래 오류를 알린다', async () => {
    const s = fakeSpawn(99, 'EBUSY')
    await expect(launchWithRetry('a.exe', { spawnFn: s.fn, tries: 2, delayMs: 1, fallback: async () => '열 수 없음' })).rejects.toMatchObject({ code: 'EBUSY' })
  })
  it('다른 오류(파일 없음)는 다시 하지 않는다', async () => {
    const s = fakeSpawn(99, 'ENOENT')
    await expect(launchWithRetry('a.exe', { spawnFn: s.fn, delayMs: 1 })).rejects.toMatchObject({ code: 'ENOENT' })
    expect(s.calls()).toBe(1)
  })
  it('디스크 파일의 sha256 을 다시 낸다', async () => {
    const f = join(mkdtempSync(join(tmpdir(), 'sgb-sha-')), 'x.bin')
    writeFileSync(f, 'hello')
    expect(await sha256File(f)).toBe(createHash('sha256').update('hello').digest('hex'))
  })
})
