// 받은 설치 파일을 실행한다. 윈도는 방금 쓴 exe 를 잠시 붙잡고 있을 수 있어(파일 닫기 직후, 보안 검사 중)
// 실행이 EBUSY·EPERM·EACCES 로 막히면 잠시 뒤 다시 해 보고, 그래도 막히면 탐색기 방식(fallback)으로 연다.
// 전자(electron) 없이 시험할 수 있게 실행 함수를 받는다.
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'

type SpawnFn = (file: string, args: string[], opts: SpawnOptions) => ChildProcess
const RETRY = new Set(['EBUSY', 'EPERM', 'EACCES', 'ETXTBSY'])

function spawnOnce(spawnFn: SpawnFn, file: string): Promise<void> {
  return new Promise((ok, bad) => {
    let child: ChildProcess
    try {
      child = spawnFn(file, [], { detached: true, stdio: 'ignore' })
    } catch (e) {
      bad(e)
      return
    }
    child.once('spawn', () => {
      child.unref()
      ok()
    })
    child.once('error', bad)
  })
}

export async function launchWithRetry(
  file: string,
  opts: { spawnFn?: SpawnFn; tries?: number; delayMs?: number; fallback?: (file: string) => Promise<string> } = {}
): Promise<'spawn' | 'fallback'> {
  const { spawnFn = nodeSpawn as SpawnFn, tries = 10, delayMs = 1000, fallback } = opts
  let last: unknown = null
  for (let i = 0; i < tries; i++) {
    try {
      await spawnOnce(spawnFn, file)
      return 'spawn'
    } catch (e) {
      last = e
      if (!RETRY.has((e as NodeJS.ErrnoException).code ?? '')) break
      if (i < tries - 1) await new Promise((r) => setTimeout(r, delayMs))
    }
  }
  // shell.openPath 는 실패하면 오류 글을, 성공하면 빈 글을 돌려준다
  if (fallback && !(await fallback(file))) return 'fallback'
  throw last instanceof Error ? last : new Error(String(last))
}

/** 디스크에 남은 파일을 다시 읽어 sha256 을 낸다(받는 동안 센 값과 따로 확인) */
export function sha256File(file: string): Promise<string> {
  return new Promise((ok, bad) => {
    const h = createHash('sha256')
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('error', bad)
      .on('end', () => ok(h.digest('hex')))
  })
}
