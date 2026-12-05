// 암호 백업(.srbak): DB 사본을 교사가 정한 암호로 암호화한다(scrypt → AES-256-GCM).
// 키(API)는 넣지 않는다. 실명은 이 PC 의 계정 암호화(DPAPI)로 한 번 더 잠겨 있어 다른 PC 에서는 풀리지 않는다.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const MAGIC = Buffer.from('SGRBAK1\0', 'latin1')
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

export function checkPassword(pw: string): void {
  if (pw.length < 8) throw new Error('백업 암호는 8자 이상으로 정해 주세요.')
}

export function encryptBackup(plain: Buffer, pw: string): Buffer {
  checkPassword(pw)
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(pw, salt, 32, SCRYPT)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(plain), c.final()])
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body])
}

export function decryptBackup(file: Buffer, pw: string): Buffer {
  if (file.length < 52 || !file.subarray(0, 8).equals(MAGIC)) throw new Error('생기부 로드맵 백업 파일이 아닙니다.')
  const salt = file.subarray(8, 24)
  const iv = file.subarray(24, 36)
  const tag = file.subarray(36, 52)
  const key = scryptSync(pw, salt, 32, SCRYPT)
  const d = createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  let out: Buffer
  try {
    out = Buffer.concat([d.update(file.subarray(52)), d.final()])
  } catch {
    throw new Error('암호가 맞지 않거나 파일이 손상되었습니다.')
  }
  if (!out.subarray(0, 16).equals(Buffer.from('SQLite format 3\0', 'latin1'))) throw new Error('백업 안의 자료가 올바르지 않습니다.')
  return out
}

// 화면 잠금 PIN: 해시만 남긴다(scrypt). 화면으로는 있음/없음만 알린다.
export function hashPin(pin: string): string {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN 은 숫자 4~8자리입니다.')
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${scryptSync(pin, salt, 32, SCRYPT).toString('hex')}`
}

export function verifyPin(pin: string, stored: string): boolean {
  const [s, h] = stored.split(':')
  if (!s || !h) return false
  const got = scryptSync(pin, Buffer.from(s, 'hex'), 32, SCRYPT)
  const want = Buffer.from(h, 'hex')
  return got.length === want.length && timingSafeEqual(got, want)
}

/** 단계별 소요 시간 요약(초). 학생 식별 정보 없이 세션·단계·시간만 다룬다. */
export function summarizeTimings(rows: { step: string; seconds: number | null }[]): { step: string; n: number; mean: number; median: number }[] {
  const steps = ['diagnose', 'analyze', 'counsel', 'content']
  return steps.map((step) => {
    const xs = rows.filter((r) => r.step === step && r.seconds != null).map((r) => r.seconds as number).sort((a, b) => a - b)
    const n = xs.length
    const mean = n ? Math.round((xs.reduce((a, b) => a + b, 0) / n) * 10) / 10 : 0
    const median = n ? (n % 2 ? xs[(n - 1) / 2] : Math.round(((xs[n / 2 - 1] + xs[n / 2]) / 2) * 10) / 10) : 0
    return { step, n, mean, median }
  })
}

export function timingsCsv(rows: { session_id: string; step: string; started_at: string; ended_at: string | null; seconds: number | null }[]): string {
  const q = (s: string | number | null): string => (s == null ? '' : /[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s))
  return '﻿session_id,step,started_at,ended_at,seconds\n' + rows.map((r) => [r.session_id, r.step, r.started_at, r.ended_at, r.seconds].map(q).join(',')).join('\n') + '\n'
}
