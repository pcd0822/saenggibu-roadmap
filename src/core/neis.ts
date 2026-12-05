// NEIS 바이트 계산 — 프롬프트 5-1 기준: 영문·숫자(ASCII) 1바이트, 그 밖의 글자 3바이트.
// 줄바꿈은 NEIS 입력 시 2바이트로 셈한다(\r\n).

export function neisBytes(text: string): number {
  let n = 0
  for (const ch of text.replace(/\r\n/g, '\n')) {
    if (ch === '\n') n += 2
    else if (ch.codePointAt(0)! < 0x80) n += 1
    else n += 3
  }
  return n
}

export function charCount(text: string): number {
  return [...text.replace(/\r\n/g, '\n')].length
}
