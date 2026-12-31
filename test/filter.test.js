import test from 'node:test';
import assert from 'node:assert/strict';
import { isBad } from '../filter.js';
test('비속어를 잡는다', () => {
  for (const s of ['시발', '씨@발', '시1발', '시 발', '씨이발', 'ㅅㅂ 새해', '병.신', '개새끼들', '이새끼', '존나 좋다', 'FUCK', 'f.u.c.k', '토토 추천', 'ㅈ ㄹ', 'ｆｕｃｋ', 'tlqkf', '시\u200b발', '개시발'])
    assert.ok(isBad(s), s);
});
test('멀쩡한 소망은 통과한다', () => {
  for (const s of ['다시 발전하는 한 해', '다시발전하자', '새로운 시발점', '전시발표 성공', '이웃집 토토로 보기', '새끼 고양이 입양', '대출 다 갚기', '가보지 못한 곳 가기', '어머니미안해요', '죽어라 공부해서 합격', '시험 합격', '신년 복 많이 받으세요', '병원 신세 안 지기', '초심을 곱씹기', '강아지 시바견 키우기', '새해 첫 출시 발표', 'Happy new year!', '개발자 취업'])
    assert.ok(!isBad(s), s);
});
