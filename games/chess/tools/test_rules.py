#!/usr/bin/env python3
"""체스 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 engine.js 를 직접 실행)

사용: python3 games/chess/tools/test_rules.py
  - 행마/합법수: perft(초기 20/400/8902, Kiwipete 48/2039/97862)
  - 캐슬링(킹사이드·퀸사이드·공격 칸 차단·권리 상실)
  - 앙파상(생성·적용·기권 상실)
  - 프로모션 Q/R/B/N
  - 체크/체크메이트(풀스 메이트)/스테일메이트
  - 기물 부족 무승부 · 50수 규칙
  - AI 3단계 합법수 선택 · 메이트 한 수 찾기
"""
import os, sys, json, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(os.path.dirname(HERE), "js", "engine.js")

JS = r"""
(engineSrc) => {
  // engine.js 는 window.ChessEngine 에 붙는다 (이미 로드됨)
  const E = window.ChessEngine;
  const results = [];
  function ok(cond, name, detail) { results.push({ ok: !!cond, name, detail: detail === undefined ? '' : String(detail) }); }
  function fen(fenStr) {
    const parts = fenStr.trim().split(/\s+/);
    const rows = parts[0].split('/');
    let str = '';
    for (const row of rows) {
      for (const ch of row) {
        if (/\d/.test(ch)) str += '.'.repeat(parseInt(ch, 10));
        else str += ch;
      }
    }
    const s = E.emptyState(parts[1] || 'w');
    for (let i = 0; i < 64; i++) s.board[i] = str[i] !== '.' ? str[i] : 0;
    const cast = parts[2] || '-';
    s.castling = { wK: cast.includes('K'), wQ: cast.includes('Q'), bK: cast.includes('k'), bQ: cast.includes('q') };
    s.ep = (parts[3] && parts[3] !== '-') ? E.parseSquare(parts[3]) : -1;
    s.half = parseInt(parts[4] || '0', 10) || 0;
    return s;
  }
  function perft(state, depth) {
    if (depth === 0) return 1;
    const moves = E.legalMoves(state);
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) {
      const u = E.makeMoveInPlace(state, m);
      n += perft(state, depth - 1);
      E.unmakeMoveInPlace(state, m, u);
    }
    return n;
  }
  function hasMove(list, uci) { return list.some(m => E.moveToUci(m) === uci); }

  // 1) 초기 위치 · perft
  const init = E.initialState();
  ok(E.legalMoves(init).length === 20, '초기 합법수 20', E.legalMoves(init).length);
  ok(perft(E.initialState(), 2) === 400, 'perft(초기,2)=400', perft(E.initialState(), 2));
  const p3 = perft(E.initialState(), 3);
  ok(p3 === 8902, 'perft(초기,3)=8902', p3);
  const kiwi = fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  const k1 = perft(kiwi, 1), k2 = perft(kiwi, 2), k3 = perft(kiwi, 3);
  ok(k1 === 48, 'perft(Kiwipete,1)=48', k1);
  ok(k2 === 2039, 'perft(Kiwipete,2)=2039', k2);
  ok(k3 === 97862, 'perft(Kiwipete,3)=97862', k3);

  // 2) 캐슬링 (킹사이드/퀸사이드)
  const cast = fen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const cm = E.legalMoves(cast);
  ok(hasMove(cm, 'e1g1'), '캐슬링 킹사이드 e1g1 생성');
  ok(hasMove(cm, 'e1c1'), '캐슬링 퀸사이드 e1c1 생성');
  let s = E.applyMove(cast, cm.find(m => E.moveToUci(m) === 'e1g1'));
  ok(s.board[62] === 'K' && s.board[61] === 'R' && s.board[60] === 0 && s.board[63] === 0, '킹사이드 캐슬링 후 K g1 · R f1');
  ok(s.castling.wK === false && s.castling.wQ === false, '캐슬링 후 흰색 캐슬링 권리 소멸');
  let s2 = E.applyMove(cast, cm.find(m => E.moveToUci(m) === 'e1c1'));
  ok(s2.board[58] === 'K' && s2.board[59] === 'R' && s2.board[56] === 0 && s2.board[60] === 0, '퀸사이드 캐슬링 후 K c1 · R d1');
  // 지나가는 칸이 공격받으면 불가 (f1 을 검은 룩이 공격)
  const castBlock = fen('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
  const cbm = E.legalMoves(castBlock);
  ok(!hasMove(cbm, 'e1g1'), 'f1 공격받으면 킹사이드 캐슬링 불가');
  ok(hasMove(cbm, 'e1c1'), 'f1 만 공격이면 퀸사이드 캐슬링은 가능');
  // 체크 중에는 불가
  const castCheck = fen('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
  const ccm = E.legalMoves(castCheck);
  ok(!hasMove(ccm, 'e1g1') && !hasMove(ccm, 'e1c1'), '체크 중에는 캐슬링 불가');
  // 사이에 말이 있으면 불가
  const castOcc = fen('4k3/8/8/8/8/8/8/R3KB1R w KQ - 0 1');
  ok(!hasMove(E.legalMoves(castOcc), 'e1g1'), 'f1 에 말이 있으면 캐슬링 불가');
  // 룩이 움직이면 권리 상실
  const rookMove = fen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  const rm = E.legalMoves(rookMove).find(m => E.moveToUci(m) === 'h1h2');
  const s3 = E.applyMove(rookMove, rm);
  ok(s3.castling.wK === false && s3.castling.wQ === true, 'h1 룩 이동 후 wK 권리 소멸 · wQ 유지');
  ok(!hasMove(E.legalMoves(s3), 'e1g1'), '룩 이동 뒤 킹사이드 캐슬링 불가');

  // 3) 앙파상
  const ep = fen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const epm = E.legalMoves(ep);
  const epMove = epm.find(m => E.moveToUci(m) === 'e5d6');
  ok(!!epMove && epMove.ep === true, '앙파상 e5d6 생성');
  const s4 = E.applyMove(ep, epMove);
  ok(s4.board[E.parseSquare('d5')] === 0 && s4.board[E.parseSquare('d6')] === 'P' && s4.board[E.parseSquare('e5')] === 0, '앙파상 후 d5 검은 폰 제거 · 백 폰 d6');
  // 두 칸 전진하면 ep 칸이 생기고, 한 수 지나면 사라진다
  const afterE4 = E.applyMove(E.initialState(), E.moveFromUci(E.initialState(), 'e2e4'));
  ok(afterE4.ep === E.parseSquare('e3'), 'e2e4 두 칸 전진 후 ep=e3');
  const afterA6 = E.applyMove(afterE4, E.moveFromUci(afterE4, 'a7a6'));
  ok(afterA6.ep === -1, '다음 수 뒤 ep 칸 소멸');
  // 앙파상은 그 직후 한 수에서만 가능 (검은 폰 d5 가 d7→d5 로 막 왔을 때)
  const epOnly = E.applyMove(fen('4k3/8/8/8/3p4/8/8/4K3 b - - 0 1'), E.moveFromUci(fen('4k3/8/8/8/3p4/8/8/4K3 b - - 0 1'), 'd4d3'));
  ok(epOnly.ep === -1, '한 칸 전진은 ep 없음');

  // 4) 프로모션
  const promo = fen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  const pm = E.legalMoves(promo).filter(m => E.squareName(m.from) === 'a7' && E.squareName(m.to) === 'a8');
  ok(pm.length === 4 && ['Q', 'R', 'B', 'N'].every(p => pm.some(m => m.promo === p)), '프로모션 4종(Q/R/B/N) 생성', pm.map(m => m.promo).join(','));
  const sq8 = E.parseSquare('a8');
  ok(E.applyMove(promo, pm.find(m => m.promo === 'Q')).board[sq8] === 'Q', '프로모션 Q 적용');
  ok(E.applyMove(promo, pm.find(m => m.promo === 'N')).board[sq8] === 'N', '프로모션 N 언더프로모션 적용');
  // 검은 폰 프로모션은 소문자
  const promoB = fen('4k3/8/8/8/8/8/p7/4K3 b - - 0 1');
  const pbm = E.legalMoves(promoB).find(m => E.squareName(m.to) === 'a1' && m.promo === 'Q');
  ok(pbm && E.applyMove(promoB, pbm).board[E.parseSquare('a1')] === 'q', '검은 폰 프로모션 → q');
  // 프로모션 잡기
  const promoCap = fen('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  ok(E.legalMoves(promoCap).some(m => E.squareName(m.from) === 'a7' && E.squareName(m.to) === 'b8' && m.promo === 'Q' && m.captured === 'r'), '프로모션 캡처(대각선) a7xb8=Q');

  // 앙파상이 아닌 대각선 잡기와 구분: 검은 폰 d5 가 이미 있고 ep=d6 인데 흰 폰이 e5 가 아니면 불가
  ok(!E.legalMoves(fen('4k3/8/8/3p4/8/4P3/8/4K3 w - d6 0 1')).some(m => m.ep), 'e3 폰은 d4 앙파상 불가');

  // 5) 체크 · 체크메이트 · 스테일메이트
  // 1.f3 e5 2.g4 Qh4#
  let f = E.initialState();
  const seq = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  for (const u of seq) { const mv = E.moveFromUci(f, u); ok(!!mv, '기보 적용 ' + u); f = E.applyMove(f, mv); }
  let st = E.getGameStatus(f);
  ok(st.over && st.result === 'b' && st.reason === 'checkmate' && st.check, '풀스 메이트(Qh4#) 체크메이트 판정', JSON.stringify(st));
  ok(E.isInCheck(f, 'w'), '풀스 메이트에서 흰 킹 체크');
  // 체크 상태에서 체크를 무시하는 수 불가
  const chk = fen('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
  ok(!E.legalMoves(chk).some(m => E.squareName(m.from) === 'e1' && E.squareName(m.to) === 'd2'), '체크 무시 수 불가(e1d2)');
  // 스테일메이트: 검은 킹 h8, 흰 킹 f7, 흰 퀸 g6, 검은 차례
  const stale = fen('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1');
  st = E.getGameStatus(stale);
  ok(st.over && st.result === 'draw' && st.reason === 'stalemate' && !st.check, '스테일메이트 무승부', JSON.stringify(st));
  ok(E.legalMoves(stale).length === 0, '스테일메이트 합법수 0');
  // 메이트 한 수: 흰 킹 f7, 흰 퀸 g6, 검은 킹 h8 → 흰 차례 Qg7#
  const mate1 = fen('7k/5K2/6Q1/8/8/8/8/8 w - - 0 1');
  const m1 = E.legalMoves(mate1).find(m => E.moveToUci(m) === 'g6g7');
  ok(!!m1, 'Qg7# 합법수 존재');
  st = E.getGameStatus(E.applyMove(mate1, m1));
  ok(st.over && st.result === 'w' && st.reason === 'checkmate', 'Qg7# 적용 후 백 승 체크메이트');

  // 6) 기물 부족 무승부 · 50수
  ok(E.insufficientMaterial(fen('4k3/8/8/8/8/8/8/4K3 w - - 0 1')) === true, 'K vs K 무승부');
  ok(E.insufficientMaterial(fen('4k3/8/8/8/8/8/8/4KB2 w - - 0 1')) === true, 'K+B vs K 무승부');
  ok(E.insufficientMaterial(fen('4k3/8/8/8/8/8/8/4KN2 w - - 0 1')) === true, 'K+N vs K 무승부');
  ok(E.insufficientMaterial(fen('2b1k3/8/8/8/8/8/8/4KB2 w - - 0 1')) === true, 'K+B vs K+B(같은 색 칸) 무승부');
  ok(E.insufficientMaterial(fen('4kb2/8/8/8/8/8/8/4KB2 w - - 0 1')) === false, 'K+B vs K+B(다른 색 칸)는 계속');
  ok(E.insufficientMaterial(fen('4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1')) === false, 'K+2B vs K 는 계속');
  ok(E.insufficientMaterial(fen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')) === false, '폰이 있으면 계속');
  const fifty = fen('4k3/8/8/8/8/8/8/R3K3 w - - 100 80');
  st = E.getGameStatus(fifty);
  ok(st.over && st.result === 'draw' && st.reason === 'fifty', '50수 규칙 무승부', JSON.stringify(st));

  // 7) AI 3단계 — 모두 합법수
  const aiPos = fen('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4');
  for (const lv of ['easy', 'normal', 'hard']) {
    const t0 = performance.now();
    const mv = E.chooseMove(aiPos, lv);
    const dt = Math.round(performance.now() - t0);
    const legal = E.legalMoves(aiPos).some(x => x.from === mv.from && x.to === mv.to && x.promo === mv.promo);
    ok(legal, 'AI ' + lv + ' 합법수 반환 (' + E.moveToUci(mv) + ', ' + dt + 'ms)', dt + 'ms');
  }
  const t1 = performance.now();
  const hard1 = E.chooseMove(mate1, 'hard');
  const stHard = E.getGameStatus(E.applyMove(mate1, hard1));
  ok(stHard.over && stHard.reason === 'checkmate' && stHard.result === 'w', 'AI 어려움 — 메이트 한 수 찾기', E.moveToUci(hard1));
  const t2 = performance.now();
  const norm1 = E.chooseMove(mate1, 'normal');
  const stNorm = E.getGameStatus(E.applyMove(mate1, norm1));
  ok(stNorm.over && stNorm.reason === 'checkmate' && stNorm.result === 'w', 'AI 보통 — 메이트 한 수 찾기', E.moveToUci(norm1));
  // AI 어려움 — 공짜 퀸 잡기
  const freeQ = fen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
  const hq = E.chooseMove(freeQ, 'hard');
  ok(E.moveToUci(hq) === 'd1d5', 'AI 어려움 — 공짜 퀸 잡기(d1d5)', E.moveToUci(hq));
  // AI 는 합법수가 없으면 null
  ok(E.chooseMove(stale, 'normal') === null, 'AI 합법수 없으면 null');

  // 8) 상태 왕복 (make/unmake 정합성)
  const back1 = E.cloneState(init);
  const lm = E.legalMoves(back1);
  const before = E.symOf(back1);
  for (const m of lm.slice(0, 5)) { const u = E.makeMoveInPlace(back1, m); E.unmakeMoveInPlace(back1, m, u); }
  ok(E.symOf(back1) === before && back1.turn === 'w' && back1.castling.wK, 'make/unmake 후 초기 상태 복원');

  return { results, total: results.length, passed: results.filter(r => r.ok).length };
}
"""

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(env={"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"})
        pg = b.new_page()
        pg.set_content("<html><body></body></html>")
        pg.add_script_tag(path=ENGINE)
        out = pg.evaluate(JS, "")
        b.close()
    fails = [r for r in out["results"] if not r["ok"]]
    for r in out["results"]:
        print(("  [PASS] " if r["ok"] else "  [FAIL] ") + r["name"] + ((" — " + r["detail"]) if (r["detail"] and not r["ok"]) else ""))
    print("\n체스 규칙 테스트: %d/%d PASS" % (out["passed"], out["total"]))
    sys.exit(0 if not fails else 1)

if __name__ == "__main__":
    main()
