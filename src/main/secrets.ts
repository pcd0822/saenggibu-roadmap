// API 키와 실명은 Electron safeStorage(Windows 사용자 계정 암호화, DPAPI)로 암호화해 둔다.
// 키는 화면(renderer)으로 돌려주지 않는다 — '있음/없음'만 알려 준다. 로그에도 쓰지 않는다.
import { safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

type KeyName = 'claude' | 'gemini'
let file = ''

export function initSecrets(userData: string): void {
  file = join(userData, 'keys.json')
}

function load(): Partial<Record<KeyName, string>> {
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

export function canEncrypt(): boolean {
  return safeStorage.isEncryptionAvailable()
}

export function setKey(name: KeyName, value: string | null): void {
  const all = load()
  if (!value) delete all[name]
  else {
    if (!canEncrypt()) throw new Error('이 PC 에서 암호화를 쓸 수 없어 키를 저장하지 않았습니다.')
    all[name] = safeStorage.encryptString(value.trim()).toString('base64')
  }
  if (Object.keys(all).length) writeFileSync(file, JSON.stringify(all))
  else if (existsSync(file)) rmSync(file)
}

export function getKey(name: KeyName): string | null {
  const v = load()[name]
  if (!v) return null
  try {
    return safeStorage.decryptString(Buffer.from(v, 'base64'))
  } catch {
    return null
  }
}

export function keyStatus(): Record<KeyName, boolean> {
  const all = load()
  return { claude: !!all.claude, gemini: !!all.gemini }
}

export function encryptText(s: string): Buffer | null {
  return canEncrypt() ? safeStorage.encryptString(s) : null
}

export function decryptText(b: Uint8Array | null): string | null {
  if (!b) return null
  try {
    return safeStorage.decryptString(Buffer.from(b))
  } catch {
    return null
  }
}
