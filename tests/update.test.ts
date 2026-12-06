// 새 버전 알림 판단(버전 비교, 설치 파일 고르기)
import { describe, expect, it } from 'vitest'
import { newerThan, pickAsset, toUpdateInfo, type GhRelease } from '@core/update'

const rel = (tag: string, extra: Partial<GhRelease> = {}): GhRelease => ({
  tag_name: tag,
  html_url: `https://github.com/pcd0822/saenggibu-roadmap/releases/tag/${tag}`,
  assets: [
    { name: 'latest.yml', browser_download_url: 'https://github.com/x/latest.yml', size: 300 },
    { name: `saenggibu-roadmap-setup-${tag.slice(1)}.exe`, browser_download_url: `https://github.com/x/setup.exe`, size: 196_000_000, digest: 'sha256:ABCDEF' }
  ],
  ...extra
})

describe('새 버전 판단', () => {
  it('자리 수가 다른 버전도 숫자로 비교한다', () => {
    expect(newerThan('0.1.10', '0.1.9')).toBe(true)
    expect(newerThan('v0.1.3', '0.1.2')).toBe(true)
    expect(newerThan('0.1.2', '0.1.2')).toBe(false)
    expect(newerThan('0.1.1', '0.1.2')).toBe(false)
    expect(newerThan('1.0', '0.9.9')).toBe(true)
  })
  it('이 버전의 설치 파일과 sha256 을 고른다', () => {
    expect(pickAsset(rel('v0.1.3'))).toEqual({ name: 'saenggibu-roadmap-setup-0.1.3.exe', url: 'https://github.com/x/setup.exe', size: 196_000_000, sha256: 'abcdef' })
    expect(pickAsset(rel('v0.1.3', { assets: [] }))).toBeNull()
  })
  it('초안·시험판·같은 버전은 알리지 않는다', () => {
    expect(toUpdateInfo(rel('v0.1.3'), '0.1.2')?.version).toBe('0.1.3')
    expect(toUpdateInfo(rel('v0.1.3', { draft: true }), '0.1.2')).toBeNull()
    expect(toUpdateInfo(rel('v0.1.3', { prerelease: true }), '0.1.2')).toBeNull()
    expect(toUpdateInfo(rel('v0.1.2'), '0.1.2')).toBeNull()
  })
})
