import { useEffect, useRef } from 'react'
import { useApp } from '../store'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'

const FOLDERS = ['01_입결', '02_모집요강', '03_기재요령', '04_컨설팅자료', '05_기타']

export function SettingsDialog(): React.JSX.Element | null {
  const { settings, updateSettings, openSettings, notify } = useApp()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  if (!settings) return null
  const first = !settings.onboarded

  const close = async (): Promise<void> => {
    if (first) await updateSettings({ onboarded: true })
    openSettings(false)
  }

  const pick = async (): Promise<void> => {
    const dir = await window.api.pickFolder()
    if (dir) {
      await updateSettings({ referenceFolder: dir })
      void window.api.folderChanged()
      notify('자료 폴더를 지정했습니다. 자료를 읽는 중입니다')
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="settings-title" onCancel={(e) => { e.preventDefault(); void close() }}>
      <header className="dialog-head">
        <h2 id="settings-title">{first ? '처음 설정' : '설정'}</h2>
        {first && <p>자료 폴더와 시연 모드를 정합니다. 나중에 설정에서 바꿀 수 있습니다.</p>}
      </header>

      <section className="setting">
        <h3>자료 폴더</h3>
        <p className="hint">
          입결, 모집요강, 기재요령 같은 대입 자료를 넣어 두는 폴더입니다. 앱은 이 폴더를 읽기만 하고 파일을 바꾸지 않습니다.
        </p>
        <div className="row">
          <code className="path">{settings.referenceFolder ?? '지정하지 않음'}</code>
          <button className="btn" onClick={() => void pick()}>
            폴더 고르기
          </button>
          {settings.demoMode && (
            <button
              className="btn ghost"
              onClick={async () => {
                await updateSettings({ referenceFolder: await window.api.demoReferencePath() })
                void window.api.folderChanged()
                notify('시연용 가상 자료 폴더를 지정했습니다')
              }}
            >
              시연용 가상 자료 쓰기
            </button>
          )}
        </div>
        <p className="hint">
          권장 하위 폴더: {FOLDERS.map((f) => <code key={f}>{f}</code>)}. 폴더가 없어도 동작하고, 빈 자료는 자료 점검 화면에서 알려 줍니다.
        </p>
      </section>

      <section className="setting">
        <h3>연구용 시연 모드</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.demoMode}
            onChange={(e) => void updateSettings({ demoMode: e.target.checked })}
          />
          가상 학생 데이터를 불러오고 화면에 "가상 데이터" 표시를 붙입니다
        </label>
        <p className="hint">끄면 가상 학생이 목록에서 지워집니다. 실제 학생 기록에는 영향이 없습니다.</p>
      </section>

      <section className="setting grid2">
        <label>
          <span>등급 체계</span>
          <select value={settings.gradeScale} onChange={(e) => void updateSettings({ gradeScale: Number(e.target.value) as 9 | 5 })}>
            <option value={9}>9등급</option>
            <option value={5} disabled>
              5등급 (준비 중)
            </option>
          </select>
        </label>
        <label>
          <span>학기당 로드맵 항목 상한</span>
          <input
            type="number"
            min={1}
            max={10}
            value={settings.roadmapCapPerTerm}
            onChange={(e) => void updateSettings({ roadmapCapPerTerm: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
          />
        </label>
        <label>
          <span>화면 잠금 (분, 0은 끔)</span>
          <input
            type="number"
            min={0}
            max={60}
            value={settings.lockMinutes}
            onChange={(e) => void updateSettings({ lockMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.showSendPreview}
            onChange={(e) => void updateSettings({ showSendPreview: e.target.checked })}
          />
          AI 호출 전 외부 전송 내용 미리보기
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.checkUpdates} onChange={(e) => void updateSettings({ checkUpdates: e.target.checked })} />
          켤 때 새 버전 확인 (깃허브에서 버전 번호만 받아 옵니다)
        </label>
      </section>

      <section className="setting">
        <h3>AI 연결</h3>
        <p className="hint">
          Claude, Gemini, 이 PC 의 로컬 모델 가운데 하나를 고릅니다. 키는 운영체제 보안 저장소에 암호화해 두고 다시 꺼내 보이지 않습니다. AI 로 나가는 글은 언제나 가명 처리됩니다. 가져오기, 성적 계산, 검색, 상담 일지, 내보내기는 AI 없이 됩니다.
        </p>
        <AiSettings />
      </section>

      {!first && <DataSettings />}

      <footer className="dialog-foot">
        <button className="btn primary" autoFocus onClick={() => void close()}>
          {first ? '시작하기' : '닫기'}
        </button>
      </footer>
    </dialog>
  )
}
