// 비속어 필터. 기호나 숫자를 끼워 넣거나(시1발) 한 글자씩 띄어 쓴 것(시 발)은 잡고,
// '다시 발전', '시발점', '토토로'처럼 우연히 겹치는 말은 통과시킨다.
const OK = /시발(?=[점역표전행생음견명송])|토토로|곱씹/g;
const BAD = new RegExp([
  '[시씨쉬슈쒸]+[이ㅣ1!]*[발팔벌빨]', '씨바', 'ㅅㅂ', 'ㅆㅂ', '시ㅂ', '씨ㅂ', 'ㅅ발', 'ㅆ발',
  '[병븅빙]신', 'ㅂㅅ', 'ㅄ', '지랄', 'ㅈㄹ', '좆', '좃같', '존나', '졸라게', 'ㅈㄴ', '씹',
  '개[새색섀]', '[이저그씹]새[끼키]', '[새색]끼야', '미친[놈년새]', '[썅쌍][놈년]', '썅', '창녀', '창년', '걸레년',
  '느금', '니애미', '니엄마', '엠창', '애미뒤', '애비뒤', '엿먹', '아가리', '닥쳐', '뒤져라', '뒈져', '나가죽',
  '한남충', '김치녀', '된장녀', '맘충', '틀딱', '짱깨', '쪽바리', '섹스', 'ㅅㅅ해', '야동', '딸딸이', '개보지',
  '카지노', '바카라', '토토',
  'f+u+c+k', 'shit', 'bitch', 'asshole', 'porn', 'nigg', 'tlqkf', 'qudtls', 'wlfkf'
].join('|'));
const EXACT = new Set(['sex', '시바', '보지', '자지', 'fuk', 'fck']);

export function isBad(text) {
  const words = text.normalize('NFC')
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase() // 전각 문자
    .replace(/\u200b|\u200c|\u200d|\ufeff/g, '').split(/\s+/)
    .map(w => w.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z]/g, '')).filter(Boolean);
  const all = [...words];
  let run = '';
  for (const w of [...words, '  ']) { // 한 글자 낱말이 이어지면 붙여서도 본다
    if (w.length === 1) run += w;
    else { if (run.length > 1) all.push(run); run = '' }
  }
  return all.some(w => EXACT.has(w) || BAD.test(w.replace(OK, '·')));
}
