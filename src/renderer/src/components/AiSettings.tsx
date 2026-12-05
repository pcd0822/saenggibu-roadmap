// AI 연결 설정. 키는 넣기·지우기만 되고 다시 꺼내 볼 수 없다(운영체제 보안 저장소에 암호화).
import { useEffect, useState } from 'react'
import { AI_MODELS, type AiProvider } from '@shared/types'
import { useApp } from '../store'

const LABEL: Record<AiProvider, string> = { none: '쓰지 않음', claude: 'Claude', gemini: 'Gemini', ollama: '이 PC 의 로컬 모델(Ollama)' }

export function AiSettings(): React.JSX.Element | null {
  const { settings, updateSettings, notify } = useApp()
  const [keys, setKeys] = useState({ claude: false, gemini: false })
  const [key, setKey] = useState('')
  const [ping, setPing] = useState<string | null>(null)
  const [words, setWords] = useState((settings?.maskWords ?? []).join('\n'))

  useEffect(() => {
    void window.api.keyStatus().then(setKeys)
  }, [])

  if (!settings) return null
  const p = settings.aiProvider

  const saveKey = async (): Promise<void> => {
    if (p !== 'claude' && p !== 'gemini') return
    try {
      setKeys(await window.api.setKey(p, key))
      setKey('')
      notify('키를 암호화해 저장했습니다')
    } catch (e) {
      notify(e instanceof Error ? e.message : '키를 저장하지 못했습니다')
    }
  }

  const test = async (): Promise<void> => {
    setPing('확인하는 중')
    const r = await window.api.pingAi()
    setPing(r.ok ? '연결되었습니다' : r.error ?? '연결하지 못했습니다')
  }

  return (
    <div className="ai-settings">
      <fieldset className="radios">
        <legend className="sr-only">AI 공급자</legend>
        {(Object.keys(LABEL) as AiProvider[]).map((k) => (
          <label key={k} className="check">
            <input type="radio" name="ai" checked={p === k} onChange={() => void updateSettings({ aiProvider: k, aiModel: '' })} />
            {LABEL[k]}
          </label>
        ))}
      </fieldset>

      {p !== 'none' && (
        <div className="grid2">
          <label>
            <span>모델</span>
            <input list="ai-models" value={settings.aiModel} placeholder={AI_MODELS[p][0]} onChange={(e) => void updateSettings({ aiModel: e.target.value.trim() })} />
            <datalist id="ai-models">
              {AI_MODELS[p].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
          {p === 'ollama' ? (
            <label>
              <span>Ollama 주소 (이 PC 만)</span>
              <input value={settings.ollamaUrl} onChange={(e) => void updateSettings({ ollamaUrl: e.target.value.trim() })} />
            </label>
          ) : (
            <label>
              <span>API 키 {keys[p] ? '(저장됨)' : '(없음)'}</span>
              <span className="row">
                <input type="password" autoComplete="off" value={key} placeholder={keys[p] ? '새 키로 바꾸려면 입력' : '키 붙여넣기'} onChange={(e) => setKey(e.target.value)} />
                <button className="btn" disabled={!key.trim()} onClick={() => void saveKey()}>
                  저장
                </button>
                {keys[p] && (
                  <button className="btn" onClick={() => void window.api.setKey(p, null).then(setKeys)}>
                    지우기
                  </button>
                )}
              </span>
            </label>
          )}
          <div className="row">
            <button className="btn" onClick={() => void test()}>
              연결 확인
            </button>
            {ping && <span className="muted">{ping}</span>}
          </div>
        </div>
      )}

      <label className="stack">
        <span>가명 처리에 더할 낱말 (한 줄에 하나: 학교명, 선생님 이름 등)</span>
        <textarea
          rows={3}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onBlur={() => void updateSettings({ maskWords: words.split('\n').map((w) => w.trim()).filter((w) => w.length >= 2) })}
        />
        <span className="hint">학생 이름·학번·연락처·○○고등학교 꼴은 따로 넣지 않아도 가립니다. 가명 처리는 끌 수 없습니다.</span>
      </label>
    </div>
  )
}
