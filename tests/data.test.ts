import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { decryptBackup, encryptBackup, hashPin, summarizeTimings, timingsCsv, verifyPin } from '../src/main/backup'

vi.mock('electron', () => ({ app: {}, dialog: {}, ipcMain: { handle: () => {} } }))
const { applyPending } = await import('../src/main/dataIpc')

function sampleDb(dir: string): Buffer {
  const f = join(dir, 'x.db')
  const db = new DatabaseSync(f)
  db.exec("CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('가상')")
  db.exec(`VACUUM INTO '${join(dir, 'copy.db').replace(/'/g, "''")}'`)
  db.close()
  return readFileSync(join(dir, 'copy.db'))
}

describe('암호 백업', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sgr-'))
  const plain = sampleDb(dir)
  it('같은 암호로만 풀리고, 암호문에 원문이 보이지 않는다', () => {
    const enc = encryptBackup(plain, '연습용암호1234')
    expect(enc.includes(Buffer.from('SQLite format 3'))).toBe(false)
    expect(decryptBackup(enc, '연습용암호1234').equals(plain)).toBe(true)
    expect(() => decryptBackup(enc, '틀린암호12345')).toThrow('암호가 맞지 않거나')
    expect(() => encryptBackup(plain, 'short')).toThrow('8자')
    expect(() => decryptBackup(Buffer.from('아무 파일'), 'x')).toThrow('백업 파일이 아닙니다')
  })
  it('되살리기·지우기는 다음 실행 때 DB 를 열기 전에 처리한다', () => {
    writeFileSync(join(dir, 'saenggibu.db'), 'old')
    writeFileSync(join(dir, 'saenggibu.db-wal'), 'wal')
    writeFileSync(join(dir, 'saenggibu.restore.db'), plain)
    expect(applyPending(dir)).toBe('restored')
    expect(readFileSync(join(dir, 'saenggibu.db')).equals(plain)).toBe(true)
    expect(existsSync(join(dir, 'saenggibu.db-wal'))).toBe(false)
    writeFileSync(join(dir, 'keys.json'), '{}')
    writeFileSync(join(dir, 'wipe.flag'), 'x')
    expect(applyPending(dir)).toBe('wiped')
    expect(existsSync(join(dir, 'saenggibu.db')) || existsSync(join(dir, 'keys.json')) || existsSync(join(dir, 'wipe.flag'))).toBe(false)
    expect(applyPending(dir)).toBe(null)
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('잠금 PIN·소요 시간', () => {
  it('PIN 은 해시로만 남고 맞는 PIN 만 통과한다', () => {
    const h = hashPin('482913')
    expect(h).not.toContain('482913')
    expect(verifyPin('482913', h)).toBe(true)
    expect(verifyPin('000000', h)).toBe(false)
    expect(() => hashPin('12a4')).toThrow('숫자')
  })
  it('단계별 평균·중앙값과 CSV(학생 정보 없음)', () => {
    const rows = [
      { session_id: 's1', step: 'diagnose', started_at: 'a', ended_at: 'b', seconds: 60 },
      { session_id: 's1', step: 'diagnose', started_at: 'a', ended_at: 'b', seconds: 120 },
      { session_id: 's2', step: 'diagnose', started_at: 'a', ended_at: 'b', seconds: 30 },
      { session_id: 's2', step: 'counsel', started_at: 'a', ended_at: 'b', seconds: 300 }
    ]
    const s = summarizeTimings(rows)
    expect(s[0]).toEqual({ step: 'diagnose', n: 3, mean: 70, median: 60 })
    expect(s[1]).toMatchObject({ step: 'analyze', n: 0 })
    const csv = timingsCsv(rows)
    expect(csv.split('\n')[0]).toBe('\uFEFFsession_id,step,started_at,ended_at,seconds')
    expect(csv.trim().split('\n')).toHaveLength(5)
  })
})
