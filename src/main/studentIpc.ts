// 학생 가져오기·편집 IPC. PDF 파일은 읽기만 하고 앱 폴더로 복사하지 않는다(해석 결과만 확인 뒤 저장).
import { readFile, stat } from 'node:fs/promises'
import { extname, basename } from 'node:path'
import { dialog, ipcMain } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { deleteStudent, getSettings, loadStudentData, nextAlias, saveStudentData, setSettings, type StudentData } from './db'
import { encryptText } from './secrets'
import { parseConsultPdf, readPdfItems, type ImportDraft } from '../import/consultPdf'
import { parseGradeCsv } from '../core/csv'
import { decodeText } from '../agent/readers'

async function draftFrom(path: string): Promise<ImportDraft & { alias: string }> {
  if (extname(path).toLowerCase() !== '.pdf') throw new Error('PDF 파일만 가져올 수 있습니다.')
  const st = await stat(path)
  if (st.size > 60 * 1024 * 1024) throw new Error('파일이 너무 큽니다(60MB 초과).')
  const items = await readPdfItems(new Uint8Array(await readFile(path)))
  return { ...parseConsultPdf(basename(path), items), alias: '' }
}

export function registerStudentIpc(db: DatabaseSync): void {
  ipcMain.handle('import:pickPdf', async () => {
    const r = await dialog.showOpenDialog({ title: '컨설팅 PDF 고르기', filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    return withAlias(await draftFrom(r.filePaths[0]))
  })
  ipcMain.handle('import:fromPath', async (_e, path: string) => withAlias(await draftFrom(String(path))))

  ipcMain.handle('import:save', (_e, data: StudentData, extra: { maskedName: string | null; schoolName: string | null; addSchool: boolean }) => {
    const enc = extra.maskedName ? encryptText(extra.maskedName) : null
    const id = saveStudentData(db, null, data, { isVirtual: false, realNameEnc: enc })
    if (extra.addSchool && extra.schoolName) {
      const words = getSettings(db).maskWords
      if (!words.includes(extra.schoolName)) setSettings(db, { maskWords: [...words, extra.schoolName] })
    }
    return id
  })

  ipcMain.handle('student:new', (_e, data: StudentData) => saveStudentData(db, null, data, { isVirtual: false }))
  ipcMain.handle('student:load', (_e, id: number) => loadStudentData(db, id))
  ipcMain.handle('student:save', (_e, id: number, data: StudentData) => saveStudentData(db, id, data))
  ipcMain.handle('student:delete', (_e, id: number) => deleteStudent(db, id))
  ipcMain.handle('student:nextAlias', () => nextAlias(db))

  ipcMain.handle('grades:pickCsv', async () => {
    const r = await dialog.showOpenDialog({ title: '성적 CSV 고르기', filters: [{ name: 'CSV', extensions: ['csv', 'txt'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    return parseGradeCsv(decodeText(await readFile(r.filePaths[0])))
  })
  ipcMain.handle('grades:parseText', (_e, text: string) => parseGradeCsv(String(text)))

  function withAlias<T extends { alias: string }>(d: T): T {
    return { ...d, alias: nextAlias(db) }
  }
}
