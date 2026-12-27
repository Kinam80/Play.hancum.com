#!/usr/bin/env python3
"""장기 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 engine.js 실행)

사용: python3 games/janggi/tools/test_rules.py
  - 차림 4종 초기 배치 · 초기 합법수 31
  - 마(멱) · 상(멱 2곳) · 졸/병(전진·좌우 + 상대 궁성 대각선) · 궁/사(궁성) · 차(직선+궁성 대각선) · 포(1개 넘기·포 못 넘음·궁성 대각선)
  - 장군 표시 · 외통(체크메이트) · 한수 쉼 · 연속 패스 점수 판정(덤 1.5) · 50수 무포획
  - AI 3단계 합법수 · 공짜 차 잡기 · 메이트 한 수
"""
import os, sys, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(os.path.dirname(HERE), "js", "engine.js")

JS = r"""
() => {
  const E = window.JanggiEngine;
  const res = [];
  function ok(cond, name, detail) { res.push({ ok: !!cond, name, detail: detail === undefined ? '' : String(detail) }); }
  function I(r, c) { return r * 9 + c; }
  function mvName(m) { return E.posName(m.from) + '>' + E.posName(m.to); }
  function hasMove(list, from, to) {
    return list.some(m => m.from === I(from[0], from[1]) && m.to === I(to[0], to[1]));
  }
  function emptyBoard(turn) {
    const s = E.initialState('an');
    s.board = new Array(90).fill(0);
    s.turn = turn || E.CHO;
    s.passStreak = 0; s.noCapture = 0; s.moveCount = 0; s.lastMove = null;
    return s;
  }
  function put(s, r, c, p) { s.board[I(r, c)] = (p === '.' ? 0 : p); }
  function movesOf(s, r, c) {
    const col = E.colorOf(s.board[I(r, c)]);
    return E.legalMoves(s, col).filter(m => m.from === I(r, c));
  }

  // 1) 차림 4종 · 초기 합법수 31 · 패스 가능
  for (const ch of ['an', 'bakkat', 'left', 'right']) {
    const s = E.initialState(ch);
    const lm = E.legalMoves(s);
    ok(lm.length === 31, '차림 ' + ch + ' 초기 합법수 31', lm.length);
    ok(E.canPass(s), '차림 ' + ch + ' 초기 패스 가능');
    ok(s.board[I(8, 4)] === 'K' && s.board[I(1, 4)] === 'k' && s.board[I(9, 3)] === 'A' && s.board[I(9, 5)] === 'A' && s.board[I(9, 4)] === 0, '차림 ' + ch + ' 궁(궁성 중앙 8,4/1,4)·사(9,3·9,5) 자리');
  }
  ok(E.initialState('an').board[I(9,4)] === 0 && E.initialState('an').board[I(0,4)] === 0, '궁성 뒷줄 가운데(9,4)는 빈칸');
  // 차림별 마/상 배치 (초: 왼쪽부터, 한: 우리 화면에서는 좌우 반대)
  const chLeft = E.initialState('left').board;   // 상마상마
  ok(chLeft[I(9,1)] === 'E' && chLeft[I(9,2)] === 'H' && chLeft[I(9,6)] === 'E' && chLeft[I(9,7)] === 'H', '왼상차림 초 배치 상·마·상·마');
  ok(chLeft[I(0,1)] === 'h' && chLeft[I(0,2)] === 'e' && chLeft[I(0,6)] === 'h' && chLeft[I(0,7)] === 'e', '왼상차림 한 배치 좌우 반전(h·e·h·e)');
  const chAn = E.initialState('an').board;       // 마상상마
  ok(chAn[I(9,1)] === 'H' && chAn[I(9,2)] === 'E' && chAn[I(9,6)] === 'E' && chAn[I(9,7)] === 'H', '안상(원앙마) 초 배치 마·상·상·마');
  const chBak = E.initialState('bakkat').board;  // 상마마상
  ok(chBak[I(9,1)] === 'E' && chBak[I(9,2)] === 'H' && chBak[I(9,6)] === 'H' && chBak[I(9,7)] === 'E', '바깥상(양귀마) 초 배치 상·마·마·상');
  const chRight = E.initialState('right').board; // 마상마상
  ok(chRight[I(9,1)] === 'H' && chRight[I(9,2)] === 'E' && chRight[I(9,6)] === 'H' && chRight[I(9,7)] === 'E', '오른상차림 초 배치 마·상·마·상');
  ok(chAn[I(7,1)] === 'C' && chAn[I(7,7)] === 'C' && chAn[I(6,0)] === 'P' && chAn[I(3,8)] === 'p' && chAn[I(2,1)] === 'c', '차·포·졸/병 고정 배치');

  // 2) 마 (직선 1 + 대각선 1, 멱)
  let s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k'); put(s, 5, 4, 'H');
  let mm = movesOf(s, 5, 4);
  ok(mm.length === 8, '빈 판 마 8방향', mm.length);
  ok(hasMove(mm, [5,4],[3,3]) && hasMove(mm, [5,4],[7,5]) && hasMove(mm, [5,4],[4,2]) && hasMove(mm, [5,4],[6,6]), '마 목적지 확인');
  put(s, 4, 4, 'P'); // 위쪽 멱 막힘 → (3,3),(3,5) 사라짐
  mm = movesOf(s, 5, 4);
  ok(mm.length === 6 && !hasMove(mm, [5,4],[3,3]) && !hasMove(mm, [5,4],[3,5]), '마 멱 막히면 위쪽 2방향 불가', mm.length);
  ok(hasMove(mm, [5,4],[7,3]) && hasMove(mm, [5,4],[6,2]), '마 멱 막혀도 다른 방향은 가능');
  // 마는 자기 편/상대 편 말을 잡을 수 있음
  put(s, 7, 5, 'p');
  ok(hasMove(movesOf(s, 5, 4), [5,4],[7,5]), '마 상대 말 잡기');
  put(s, 7, 3, 'P');
  ok(!hasMove(movesOf(s, 5, 4), [5,4],[7,3]), '마 자기 말 칸 불가');

  // 3) 상 (직선 1 + 대각선 2, 멱 2곳)
  s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k'); put(s, 5, 4, 'E');
  let em = movesOf(s, 5, 4);
  ok(em.length === 8, '빈 판 상 8방향', em.length);
  ok(hasMove(em, [5,4],[2,2]) && hasMove(em, [5,4],[2,6]) && hasMove(em, [5,4],[3,1]) && hasMove(em, [5,4],[3,7]) && hasMove(em, [5,4],[7,1]) && hasMove(em, [5,4],[8,6]), '상 목적지 (3,2)/(2,3) 오프셋');
  put(s, 4, 4, 'P'); // 첫 멱 → (2,2),(2,6) 불가
  em = movesOf(s, 5, 4);
  ok(em.length === 6 && !hasMove(em, [5,4],[2,2]) && !hasMove(em, [5,4],[2,6]), '상 첫 번째 멱 막힘', em.length);
  put(s, 4, 4, '.'); put(s, 4, 3, 'P'); // (3,1) 의 두 번째 멱: 경로 (5,3) → (4,2)... (4,3) 은 무관
  em = movesOf(s, 5, 4);
  ok(em.length === 8, '상 멱 아닌 자리(4,3)는 막지 않음', em.length);
  put(s, 4, 3, '.'); put(s, 4, 2, 'P'); // (3,1) 의 두 번째 멱
  em = movesOf(s, 5, 4);
  ok(em.length === 7 && !hasMove(em, [5,4],[3,1]), '상 두 번째 멱 막힘(3,1)', em.length);
  // 상은 강을 건넌다 (판 전체 이동)
  ok(hasMove(em, [5,4],[8,6]), '상은 아래(초 진영)까지 이동 가능');

  // 4) 졸/병
  s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k'); put(s, 5, 4, 'P');
  let pm = movesOf(s, 5, 4);
  ok(pm.length === 3 && hasMove(pm, [5,4],[4,4]) && hasMove(pm, [5,4],[5,3]) && hasMove(pm, [5,4],[5,5]) && !hasMove(pm, [5,4],[6,4]), '졸: 전진·좌우 3방향 (뒤로 불가)');
  put(s, 5, 4, '.'); put(s, 1, 4, 'P'); // 한 궁성 중앙
  pm = movesOf(s, 1, 4);
  ok(pm.length === 5 && hasMove(pm, [1,4],[0,4]) && hasMove(pm, [1,4],[0,3]) && hasMove(pm, [1,4],[0,5]) && hasMove(pm, [1,4],[1,3]) && hasMove(pm, [1,4],[1,5]) && !hasMove(pm, [1,4],[2,4]), '졸(상대 궁성 중앙): 전진·좌우·대각선 전진 2');
  put(s, 1, 4, '.'); put(s, 1, 3, 'P'); // 한 궁성 왼쪽 변(중간) — 대각선 없음
  pm = movesOf(s, 1, 3);
  ok(pm.length === 3 && !hasMove(pm, [1,3],[0,4]) && !hasMove(pm, [1,3],[0,2]), '궁성 변(중간)의 졸은 대각선 없음', pm.map(mvName).join(','));
  put(s, 1, 3, '.'); put(s, 2, 3, 'P'); // 한 궁성 모서리(2,3) → 대각선 전진 (1,4) 가능
  pm = movesOf(s, 2, 3);
  ok(hasMove(pm, [2,3],[1,4]) && hasMove(pm, [2,3],[1,3]) && hasMove(pm, [2,3],[2,4]), '궁성 모서리 졸: 대각선 전진 (1,4) 가능');
  put(s, 2, 3, '.'); put(s, 8, 4, 'p'); // 한 병, 초 궁성 중앙
  pm = movesOf(s, 8, 4);
  ok(pm.length === 5 && hasMove(pm, [8,4],[9,4]) && hasMove(pm, [8,4],[9,3]) && hasMove(pm, [8,4],[9,5]) && !hasMove(pm, [8,4],[7,4]), '병(초 궁성 중앙): 앞·옆·대각선 앞(9,3/9,5), 뒤 불가');
  // 상대 궁성이 아니면 대각선 불가
  put(s, 8, 4, '.'); put(s, 5, 4, 'p');
  ok(movesOf(s, 5, 4).length === 3, '궁성 밖 병은 대각선 불가');
  // 맨 끝줄 졸: 옆으로만
  put(s, 5, 4, '.'); put(s, 0, 4, 'P'); // 한 궁성 맨 윗줄 중앙 (0,4): 전진 불가, 옆 (0,3)/(0,5) 가능
  pm = movesOf(s, 0, 4);
  ok(!hasMove(pm, [0,4],[-1,4]) && hasMove(pm, [0,4],[0,3]) && hasMove(pm, [0,4],[0,5]), '끝줄 졸: 옆으로만');

  // 5) 궁 · 사 (궁성 안, 대각선 포함)
  s = emptyBoard(); put(s, 8, 4, 'K'); put(s, 0, 4, 'k');
  ok(movesOf(s, 8, 4).length === 8, '궁(궁성 중앙) 8방향', movesOf(s, 8, 4).length);
  put(s, 8, 4, '.'); put(s, 9, 4, 'K');
  let km = movesOf(s, 9, 4);
  ok(km.length === 3 && hasMove(km, [9,4],[8,4]) && hasMove(km, [9,4],[9,3]) && hasMove(km, [9,4],[9,5]) && !hasMove(km, [9,4],[8,3]), '궁(밑변 중앙): 궁성 안 3방향, 궁성 밖 불가');
  put(s, 9, 4, '.'); put(s, 9, 3, 'A'); put(s, 8, 4, 'K');
  let am = movesOf(s, 9, 3);
  ok(am.length === 2 && hasMove(am, [9,3],[9,4]) && hasMove(am, [9,3],[8,3]) && !hasMove(am, [9,3],[8,4]), '사(모서리): 직선 2곳(대각선 중앙은 궁이 차지)', am.length);
  put(s, 9, 3, '.'); put(s, 8, 4, '.'); put(s, 8, 4, 'A'); put(s, 9, 4, 'K');
  am = movesOf(s, 8, 4);
  ok(am.length === 7, '사(중앙): 8방향 중 궁이 차지한 1곳 제외 7', am.length);
  put(s, 8, 4, '.'); put(s, 9, 4, 'K'); put(s, 9, 3, 'A'); put(s, 9, 5, '.'); put(s, 8, 3, '.');
  ok(!hasMove(movesOf(s, 9, 3), [9,3],[8,2]) && hasMove(movesOf(s, 9, 3), [9,3],[8,4]), '사(모서리): 궁성 대각선(8,4) 가능, 궁성 밖 불가');
  // 궁성 밖으로 나가려는 수 없음: 궁 (7,4) → (6,4) 불가
  put(s, 8, 4, '.'); put(s, 7, 4, 'K');
  km = movesOf(s, 7, 4);
  ok(!hasMove(km, [7,4],[6,4]) && hasMove(km, [7,4],[8,4]), '궁은 궁성 밖(6,4)으로 못 나감');

  // 6) 차 (직선 + 궁성 대각선)
  s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k'); put(s, 7, 3, 'R');
  let rm = movesOf(s, 7, 3);
  ok(rm.length === 19, '차(궁성 모서리): 직선 17 + 대각선 2 = 19', rm.length);
  ok(hasMove(rm, [7,3],[8,4]) && hasMove(rm, [7,3],[9,5]), '차 궁성 대각선 (8,4)·(9,5) 이동');
  put(s, 8, 4, 'P'); // 중심에 자기 말 → 대각선 막힘
  rm = movesOf(s, 7, 3);
  ok(!hasMove(rm, [7,3],[9,5]) && !hasMove(rm, [7,3],[8,4]), '차 대각선 위 말이 막으면 불가');
  put(s, 8, 4, 'p'); // 상대 말 → 잡을 수 있고 그 너머로는 불가
  rm = movesOf(s, 7, 3);
  ok(hasMove(rm, [7,3],[8,4]) && !hasMove(rm, [7,3],[9,5]), '차 대각선에서 상대 말 잡고 멈춤');
  put(s, 8, 4, '.'); put(s, 7, 3, '.'); put(s, 8, 4, 'R'); put(s, 9, 4, 'K');
  rm = movesOf(s, 8, 4);
  ok(hasMove(rm, [8,4],[7,3]) && hasMove(rm, [8,4],[7,5]) && hasMove(rm, [8,4],[9,3]) && hasMove(rm, [8,4],[9,5]), '차(궁성 중앙) 대각선 4모서리');
  // 궁성 밖에서는 대각선 불가: (5,4) 차 → (4,3) 같은 대각선 없음
  put(s, 8, 4, '.'); put(s, 5, 4, 'R');
  rm = movesOf(s, 5, 4);
  ok(!rm.some(m => m.to === I(4,3) || m.to === I(4,5)), '궁성 밖 차는 대각선 불가');

  // 7) 포 (정확히 1개 넘기, 포는 못 넘음/못 잡음, 궁성 대각선)
  s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k'); put(s, 5, 4, 'C'); put(s, 5, 2, 'P');
  let cm = movesOf(s, 5, 4);
  ok(cm.length === 2 && hasMove(cm, [5,4],[5,1]) && hasMove(cm, [5,4],[5,0]), '포: 졸 하나 넘어 왼쪽 (5,1)·(5,0)만', cm.map(mvName).join(','));
  ok(!hasMove(cm, [5,4],[5,3]) && !hasMove(cm, [5,4],[4,4]) && !hasMove(cm, [5,4],[6,4]), '포: 넘을 말이 없으면 못 감');
  put(s, 5, 0, 'p');
  cm = movesOf(s, 5, 4);
  ok(hasMove(cm, [5,4],[5,0]) && cm.length === 2, '포: 넘어서 첫 상대 말 잡기');
  put(s, 5, 1, 'p'); // 화면: C(5,4) [5,3 .] [5,2 P] [5,1 p] [5,0 p]
  cm = movesOf(s, 5, 4);
  ok(hasMove(cm, [5,4],[5,3]) === false && hasMove(cm, [5,4],[5,1]) && !hasMove(cm, [5,4],[5,0]), '포: 넘은 뒤 첫 상대 말만 잡고 그 너머 불가');
  put(s, 5, 1, '.'); put(s, 5, 0, '.'); put(s, 5, 2, 'c'); // 다리가 포
  cm = movesOf(s, 5, 4);
  ok(cm.length === 0, '포는 포를 넘지 못한다', cm.length);
  put(s, 5, 2, '.'); put(s, 5, 2, 'p'); put(s, 5, 0, 'c'); // 다리는 병(비포), 너머는 포
  cm = movesOf(s, 5, 4);
  ok(!hasMove(cm, [5,4],[5,0]) && hasMove(cm, [5,4],[5,1]), '포는 포를 잡지 못한다');
  // 궁성 대각선 넘기: 포(7,3) − 다리(8,4) − 목표(9,5)
  s = emptyBoard(); put(s, 9, 4, 'K'); put(s, 0, 4, 'k');
  put(s, 7, 3, 'C'); put(s, 8, 4, 'P');
  cm = movesOf(s, 7, 3);
  ok(hasMove(cm, [7,3],[9,5]), '포 궁성 대각선 넘기: (7,3)→(9,5)');
  put(s, 9, 5, 'p');
  ok(hasMove(movesOf(s, 7, 3), [7,3],[9,5]), '포 궁성 대각선 넘어 상대 말 잡기');
  put(s, 9, 5, 'c');
  ok(!hasMove(movesOf(s, 7, 3), [7,3],[9,5]), '포 궁성 대각선: 상대 포는 못 잡음');
  put(s, 9, 5, '.'); put(s, 8, 4, 'c');
  ok(movesOf(s, 7, 3).length === 0 || !hasMove(movesOf(s, 7, 3), [7,3],[9,5]), '포 궁성 대각선: 다리가 포면 못 넘음');

  // 8) 장군 · 합법수 필터 (장군을 무시하는 수 불가)
  s = emptyBoard(); put(s, 1, 4, 'k'); put(s, 9, 4, 'K'); put(s, 7, 4, 'R'); // 차가 한 궁을 위협
  ok(E.isInCheck(s, E.HAN), '차의 세로줄 공격으로 한 궁 장군');
  let hm = E.legalMoves(s, E.HAN);
  ok(hm.length > 0, '장군 상태에서도 응수(멍군) 있음', hm.length);
  ok(hm.every(m => { const c = E.applyMove(s, m); return !E.isInCheck(c, E.HAN); }), '장군 응수는 모두 장군을 벗어난다');
  ok(!hasMove(hm, [1,4],[2,4]), '장군을 피하지 않는 수(같은 세로줄)는 불가');
  ok(E.canPass(s, E.HAN) === false && E.canPass(E.initialState('an')) === true, '장군 상태에서는 한수 쉼 불가 · 평소에는 가능');
  // 포의 장군: 다리 하나 넘어 궁 위협
  s = emptyBoard(); put(s, 1, 4, 'k'); put(s, 9, 4, 'K'); put(s, 6, 4, 'C'); put(s, 4, 4, 'P');
  ok(E.isInCheck(s, E.HAN), '포(다리 1개)의 장군');
  put(s, 4, 4, 'c');
  ok(!E.isInCheck(s, E.HAN), '다리가 포면 장군 아님');
  // 마의 장군 + 멱 막힘
  s = emptyBoard(); put(s, 1, 4, 'k'); put(s, 9, 4, 'K'); put(s, 3, 5, 'H');
  ok(E.isInCheck(s, E.HAN), '마의 장군');
  put(s, 2, 5, 'E'); // 멱 자리를 상으로 막음 (졸이면 궁성 대각선으로 오히려 장군)
  ok(!E.isInCheck(s, E.HAN), '마 멱 막히면 장군 아님');

  // 9) 외통(체크메이트)
  // 한 궁 d10(0,3), 사 (0,4)·(1,3), 상 (1,4) 에 막혀 있고, 초 차 a10(0,0) 이 맨 윗줄로 장군
  const mateRows = [
    'R..ka....',
    '...ae....',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '....K....'
  ].join('/');
  let ms = E.stateFromString(mateRows, E.HAN);
  ok(E.isInCheck(ms, E.HAN), '외통 직전: 한 궁 장군');
  ok(E.legalMoves(ms).length === 0, '외통: 한 합법수 0', E.legalMoves(ms).length);
  let st = E.getGameStatus(ms);
  ok(st.over && st.reason === 'checkmate' && st.result === E.CHO, '외통 판정: 초 승', JSON.stringify({over:st.over,reason:st.reason,result:st.result}));
  // 안 놓았을 때: 장군이 아니면 합법수(궁 이동) 있음
  const notMateRows = mateRows.replace('R..ka....', '...ka....');
  let nms = E.stateFromString(notMateRows, E.HAN);
  st = E.getGameStatus(nms);
  ok(!st.over && !st.check && E.legalMoves(nms).length > 0, '차가 없으면 장군도 외통도 아님', E.legalMoves(nms).length);

  // 10) 한수 쉼 · 연속 패스 점수 판정 · 덤 1.5
  let init = E.initialState('an');
  let sc0 = E.score(init);
  ok(sc0.cho === 72 && sc0.han === 73.5, '초기 점수 초 72 · 한 73.5(덤 1.5)', JSON.stringify(sc0));
  let ps = E.applyPass(init);
  ok(ps.turn === E.HAN && ps.passStreak === 1, '한수 쉼: 차례 넘김');
  st = E.getGameStatus(ps);
  ok(!st.over, '패스 1회로는 계속');
  let ps2 = E.applyPass(ps);
  st = E.getGameStatus(ps2);
  ok(st.over && st.reason === 'score' && st.result === E.HAN, '연속 패스 → 점수 판정(한 승, 덤 1.5)', JSON.stringify(st.result));
  // 기물을 잡으면 점수 변화
  s = E.initialState('an');
  s.board[I(2, 1)] = 0; // 한 포 제거
  ok(E.score(s).cho === 72 && E.score(s).han === 66.5, '한 포(7점) 잡히면 66.5', JSON.stringify(E.score(s)));
  // 50수(양쪽 100수) 무포획 → 점수 판정
  let nc = E.initialState('an'); nc.noCapture = 100;
  st = E.getGameStatus(nc);
  ok(st.over && st.reason === 'score' && st.result === E.HAN, '50수 무포획 → 점수 판정');

  // 11) AI 3단계
  const pos = E.stateFromString([
    '....k....',
    '.........',
    '.........',
    '.........',
    '.........',
    '....r....',
    '.........',
    '....R....',
    '.........',
    '....K....'
  ].join('/'), E.CHO);
  // 초 차(7,4) 가 한 차(5,4)를 위로 공격 — 잡으면 공짜
  for (const lv of ['easy', 'normal', 'hard']) {
    const t0 = performance.now();
    const mv = E.chooseMove(pos, lv);
    const dt = Math.round(performance.now() - t0);
    const legal = E.legalMoves(pos).some(x => x.from === mv.from && x.to === mv.to);
    ok(legal, 'AI ' + lv + ' 합법수 (' + mvName(mv) + ', ' + dt + 'ms)');
  }
  const hq = E.chooseMove(pos, 'hard');
  ok(hq.from === I(7, 4) && hq.to === I(5, 4), 'AI 어려움 — 공짜 차 잡기 (h3→h5)', mvName(hq));
  const nq = E.chooseMove(pos, 'normal');
  ok(nq.from === I(7, 4) && nq.to === I(5, 4), 'AI 보통 — 공짜 차 잡기', mvName(nq));
  // 메이트 한 수: 초 차 (2,0) → (0,0)
  const mateIn1Rows = [
    '...ka....',
    '...ae....',
    'R........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '....K....'
  ].join('/');
  const m1 = E.stateFromString(mateIn1Rows, E.CHO);
  const hmv = E.chooseMove(m1, 'hard');
  const after = E.applyMove(m1, hmv);
  const stm = E.getGameStatus(after);
  ok(hmv.from === I(2, 0) && hmv.to === I(0, 0) && stm.over && stm.reason === 'checkmate', 'AI 어려움 — 외통 한 수 (c8→a10)', mvName(hmv) + ' ' + stm.reason);
  ok(E.chooseMove(ms, 'hard') === null, 'AI 합법수 없으면 null');

  // 12) make/unmake 복원
  let back = E.cloneState(init);
  const before = back.board.join(',');
  const lm = E.legalMoves(back);
  for (const m of lm.slice(0, 6)) { const u = E.makeMoveInPlace(back, m); E.unmakeMoveInPlace(back, m, u); }
  ok(back.board.join(',') === before && back.turn === E.CHO && back.moveCount === 0, 'make/unmake 후 초기 상태 복원');

  return { results: res, total: res.length, passed: res.filter(r => r.ok).length };
}
"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(env={"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"})
        pg = b.new_page()
        pg.set_content("<html><body></body></html>")
        pg.add_script_tag(path=ENGINE)
        out = pg.evaluate(JS)
        b.close()
    fails = [r for r in out["results"] if not r["ok"]]
    for r in out["results"]:
        print(("  [PASS] " if r["ok"] else "  [FAIL] ") + r["name"] + ((" — " + r["detail"]) if (r["detail"] and not r["ok"]) else ""))
    print("\n장기 규칙 테스트: %d/%d PASS" % (out["passed"], out["total"]))
    sys.exit(0 if not fails else 1)

if __name__ == "__main__":
    main()
