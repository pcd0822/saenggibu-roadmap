// 새 버전 판단(전자 없이 시험할 수 있는 순수 함수). 앱 쪽 동작은 main/updater.ts
export interface UpdateInfo {
  version: string // 새 버전(앞 v 없음)
  current: string
  notesUrl: string // 릴리스 페이지
  asset: { name: string; url: string; size: number; sha256: string | null } | null
}
export type UpdateProgress = { state: 'downloading'; received: number; total: number } | { state: 'starting' } | { state: 'error'; message: string }

/** "0.1.10" > "0.1.9". 앞 v·뒤 -rc 같은 꼬리는 버전 비교에서 뺀다 */
export function newerThan(a: string, b: string): boolean {
  const p = (v: string): number[] => v.replace(/^v/i, '').split(/[-+]/)[0].split('.').map((x) => Number(x) || 0)
  const x = p(a)
  const y = p(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  }
  return false
}

export interface GhRelease {
  tag_name: string
  html_url: string
  draft?: boolean
  prerelease?: boolean
  assets: { name: string; browser_download_url: string; size: number; digest?: string | null }[]
}

/** 릴리스에서 이 버전의 윈도 설치 파일을 고른다 */
export function pickAsset(rel: GhRelease): UpdateInfo['asset'] {
  const v = rel.tag_name.replace(/^v/i, '')
  const a = rel.assets.find((x) => x.name === `saenggibu-roadmap-setup-${v}.exe`) ?? rel.assets.find((x) => /setup.*\.exe$/i.test(x.name))
  if (!a) return null
  const sha = a.digest?.startsWith('sha256:') ? a.digest.slice(7).toLowerCase() : null
  return { name: a.name, url: a.browser_download_url, size: a.size, sha256: sha }
}

export function toUpdateInfo(rel: GhRelease, current: string): UpdateInfo | null {
  if (rel.draft || rel.prerelease) return null
  const version = rel.tag_name.replace(/^v/i, '')
  if (!newerThan(version, current)) return null
  return { version, current, notesUrl: rel.html_url, asset: pickAsset(rel) }
}

