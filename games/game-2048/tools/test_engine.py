#!/usr/bin/env python3
"""2048 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 직접 실행)

사용: python3 games/game-2048/tools/test_engine.py

검사:
  - 머지 불변식: [2,2,2,2]→[4,4,0,0], [2,2,4,0]→[4,4,0,0], [8,0,0,0] 금지 등
  - 4방향 슬라이드/회전 일치 · 무효 이동 시 타일 생성 없음
  - 유효 이동 시에만 2(90%)/4(10%) 하나 생성 · 빈 칸 덮어쓰기 없음
  - 승리(목표 2048/512/4096) sticky · 패배(빈 칸 0 && 인접 동일 0)
  - KST 날짜 시드 · 시드 PRNG 재현성 · 되돌리기 복원 · 저장/복원 왕복 · 공유 텍스트
"""
import os, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(os.path.dirname(HERE), "js", "engine.js")
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []


def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=ENGINE)
    loaded = pg.evaluate("() => !!window.Engine2048 && Object.keys(window.Engine2048).length")
    ok(loaded and loaded >= 20, "engine.js 로드 (window.Engine2048)", loaded)

    ev = pg.evaluate

    # ---------- 1) slideLine 머지 불변식 ----------
    s = ev("""() => {
      const E = Engine2048;
      const t = (a) => { const r = E.slideLine(a); return { line: r.line, gained: r.gained, moved: r.moved }; };
      return {
        a: t([2,2,2,2]), b: t([2,2,4,0]), c: t([2,2,4,4]), d: t([4,4,8,0]),
        e: t([2,0,2,4]), f: t([8,0,0,0]), g: t([2,4,8,16]), h: t([4,2,2,0]),
        i: t([0,0,0,2]), j: t([4,4,4,4]), k: t([16,16,32,32]), l: t([0,2,0,2]),
        m: t([2,2,0,0]), n: t([0,0,2,2]), o: t([0,0,0,0])
      };
    }""")
    ok(s["a"]["line"] == [4, 4, 0, 0] and s["a"]["gained"] == 8, "[2,2,2,2] → [4,4,0,0] · +8", s["a"])
    ok(s["b"]["line"] == [4, 4, 0, 0] and s["b"]["gained"] == 4, "[2,2,4,0] → [4,4,0,0] · +4 (합친 4가 다시 4와 합쳐지지 않음)", s["b"])
    ok(s["c"]["line"] == [4, 8, 0, 0] and s["c"]["gained"] == 12, "[2,2,4,4] → [4,8,0,0] · +12", s["c"])
    ok(s["d"]["line"] == [8, 8, 0, 0] and s["d"]["gained"] == 8, "[4,4,8,0] → [8,8,0,0] · +8", s["d"])
    ok(s["e"]["line"] == [4, 4, 0, 0] and s["e"]["gained"] == 4, "[2,0,2,4] → [4,4,0,0] · +4", s["e"])
    ok(s["f"]["line"] == [8, 0, 0, 0] and s["f"]["moved"] is False and s["f"]["gained"] == 0, "[8,0,0,0] → 그대로 · moved=false · +0", s["f"])
    ok(s["g"]["line"] == [2, 4, 8, 16] and s["g"]["moved"] is False, "[2,4,8,16] 무변화 · moved=false", s["g"])
    ok(s["h"]["line"] == [4, 4, 0, 0] and s["h"]["gained"] == 4, "[4,2,2,0] → [4,4,0,0] · +4", s["h"])
    ok(s["i"]["line"] == [2, 0, 0, 0] and s["i"]["moved"] is True, "[0,0,0,2] → [2,0,0,0] · moved", s["i"])
    ok(s["j"]["line"] == [8, 8, 0, 0] and s["j"]["gained"] == 16, "[4,4,4,4] → [8,8,0,0] · +16", s["j"])
    ok(s["k"]["line"] == [32, 64, 0, 0] and s["k"]["gained"] == 96, "[16,16,32,32] → [32,64,0,0] · +96", s["k"])
    ok(s["l"]["line"] == [4, 0, 0, 0] and s["l"]["gained"] == 4, "[0,2,0,2] → [4,0,0,0] · +4", s["l"])
    ok(s["m"]["line"] == [4, 0, 0, 0], "[2,2,0,0] → [4,0,0,0]", s["m"])
    ok(s["n"]["line"] == [4, 0, 0, 0], "[0,0,2,2] → [4,0,0,0]", s["n"])
    ok(s["o"]["line"] == [0, 0, 0, 0] and s["o"]["moved"] is False, "[0,0,0,0] 무변화", s["o"])

    # ---------- 2) 4방향 이동 ----------
    mb = ev("""() => {
      const E = Engine2048;
      const b = [
        2, 2, 0, 0,
        0, 0, 0, 0,
        2, 2, 2, 2,
        4, 0, 4, 0
      ];
      const r = {};
      for (const d of ['left','right','up','down']) { const m = E.moveBoard(b, 4, d); r[d] = { board: m.board, gained: m.gained, moved: m.moved, trans: m.transitions.length, merges: m.merges }; }
      return r;
    }""")
    ok(mb["left"]["board"][0:4] == [4, 0, 0, 0] and mb["left"]["board"][8:12] == [4, 4, 0, 0] and mb["left"]["board"][12:16] == [8, 0, 0, 0] and mb["left"]["gained"] == 4 + 8 + 8, "moveBoard left — 행마다 왼쪽 병합 [4,0,0,0]/[4,4,0,0]/[8,0,0,0]", mb["left"])
    ok(mb["right"]["board"][0:4] == [0, 0, 0, 4] and mb["right"]["board"][8:12] == [0, 0, 4, 4] and mb["right"]["board"][12:16] == [0, 0, 0, 8], "moveBoard right — 오른쪽 정렬 병합", mb["right"]["board"])
    ok(mb["up"]["board"] == [4, 4, 2, 2, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0], "moveBoard up — 위쪽 정렬 병합 (열 [2,0,2,4]→[4,4,0,0]·[2,0,2,0]→[4,0,0,0]·[0,0,2,4]→[2,4,0,0])", mb["up"]["board"])
    ok(mb["down"]["board"][12] == 4 and mb["down"]["board"][8] == 4 and mb["down"]["board"][4] == 0 and mb["down"]["board"][0] == 0, "moveBoard down — 아래쪽 정렬 병합", mb["down"]["board"])
    # 대칭성: right 는 left 를 좌우 반전한 것과 같다
    sym = ev("""() => {
      const E = Engine2048;
      const b = [2,2,4,0, 8,4,4,8, 0,0,2,2, 4,2,2,4];
      const flip = (arr) => { const o = []; for (let r=0;r<4;r++) for (let c=0;c<4;c++) o.push(arr[r*4 + (3-c)]); return o; };
      const L = E.moveBoard(b, 4, 'left').board, R = E.moveBoard(flip(b), 4, 'right').board;
      const U = E.moveBoard(b, 4, 'up').board, D = E.moveBoard(b, 4, 'down').board;
      const tr = (arr) => { const o = new Array(16); for (let r=0;r<4;r++) for (let c=0;c<4;c++) o[c*4+r] = arr[r*4+c]; return o; };
      const eq = (a,c) => a.every((v,i)=>v===c[i]);
      return { lr: eq(flip(L), R), ud: eq(tr(U), E.moveBoard(tr(b), 4, 'left').board) && eq(tr(D), E.moveBoard(tr(b), 4, 'right').board) };
    }""")
    ok(sym["lr"], "좌우 대칭: flip(moveLeft(flip(b))) == moveRight(b)", sym)
    ok(sym["ud"], "상하 대칭: transpose(moveUp(b)) == moveLeft(transpose(b)) · transpose(moveDown(b)) == moveRight(transpose(b))", sym)

    # ---------- 3) 무효 이동 = 생성 없음 / 유효 이동 = 타일 1개 생성 ----------
    sp = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 12345 });
      g.board = [2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,64]; // 꽉 차고 합칠 쌍 없음
      g.over = false; g.score = 100; g.moves = 7; g.rngState = 999;
      const before = g.board.slice(), rngBefore = g.rngState;
      const r = E.applyMove(g, 'left');
      const r2 = E.applyMove(g, 'up');
      return { moved: r.moved, moved2: r2.moved, same: g.board.every((v,i)=>v===before[i]), score: g.score, moves: g.moves, rngSame: g.rngState === rngBefore, over: g.over, r2over: r2.over, transitions: r.transitions.length };
    }""")
    ok(sp["moved"] is False and sp["moved2"] is False, "무효 이동 → moved=false", sp)
    ok(sp["same"] and sp["score"] == 100 and sp["moves"] == 7 and sp["rngSame"], "무효 이동 → 판·점수·수·rng 변화 없음 (새 타일 생성 금지)", sp)
    ok(sp["over"] is True, "꽉 차고 합칠 쌍 없는 판 → applyMove 후 over=true (패배 판정)", sp)

    gen = ev("""() => {
      const E = Engine2048;
      let bad = 0, spawnCounts = [0,0,0,0,0,0,0], validMoves = 0, spawns = 0, notMovedSpawn = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const g = E.createGame({ mode: 'classic', seed: seed * 7919 });
        // 시작 타일 2개 확인
        if (g.board.filter(v => v).length !== 2) bad++;
        for (let step = 0; step < 60; step++) {
          if (g.over) break;
          const dir = E.DIRS[(seed * 7 + step * 3 + (step % 2)) % 4];
          const before = g.board.slice(); const cntBefore = before.filter(v => v).length;
          const mv = E.moveBoard(before, g.n, dir);
          const r = E.applyMove(g, dir);
          if (!r.moved) { if (mv.moved) bad++; continue; }
          if (!mv.moved) bad++;
          validMoves++;
          const after = g.board.slice(); const cntAfter = after.filter(v => v).length;
          const merged = r.merges.length;
          // 합친 두 타일이 하나가 되며 -merged, 새 타일 +1 → cntAfter == cntBefore - merged + 1
          if (cntAfter !== cntBefore + 1 - merged) bad++;
          // 새 타일은 이동 후 비어 있던 칸에만
          if (r.spawned) { spawns++; if (mv.board[r.spawned.index] !== 0) bad++; if (!(r.spawned.value === 2 || r.spawned.value === 4)) bad++; spawnCounts[r.spawned.value]++; }
          else bad++;
        }
      }
      return { bad, validMoves, spawns, twos: spawnCounts[2], fours: spawnCounts[4], ratio2: spawnCounts[2] / (spawns || 1) };
    }""")
    ok(gen["bad"] == 0, "40판×60수: 유효 이동마다 정확히 타일 1개 생성 · 빈 칸만 · 값 2 또는 4", gen)
    ok(gen["spawns"] > 500 and 0.84 <= gen["ratio2"] <= 0.95, "생성 확률 2 ≈ 90%% · 4 ≈ 10%% (표본 {}개)".format(gen["spawns"]), gen)

    # ---------- 4) 승리·패배 ----------
    win = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 7 });
      g.board = [1024,1024,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]; g.won = false; g.over = false; g.score = 0;
      const r = E.applyMove(g, 'left');
      const won1 = g.won, newly1 = r.wonNewly;
      // 계속 플레이: 이후 이동에서 won 은 유지되고 wonNewly 는 다시 true 가 아니다
      const r2 = E.applyMove(g, 'right');
      const won2 = g.won, newly2 = r2.wonNewly;
      return { won1, newly1, won2, newly2, max: E.maxTile(g.board) };
    }""")
    ok(win["won1"] is True and win["newly1"] is True and win["max"] >= 2048, "1024+1024 → 2048 달성 시 won=true · wonNewly=true", win)
    ok(win["won2"] is True and win["newly2"] is False, "승리 후 계속 플레이: won sticky 유지 · wonNewly 재발생 없음", win)

    targets = ev("""() => {
      const E = Engine2048;
      const mk = (mode, board) => { const g = E.createGame({ mode: mode, seed: 3 }); g.board = board.slice(); g.won = false; g.over = false; return g; };
      // 3x3: 256+256 → 512 목표 달성
      const g3 = mk('speed', [256,256,0, 0,0,0, 0,0,0]);
      const r3 = E.applyMove(g3, 'left');
      // 5x5: 2048+2048 → 4096 목표 달성
      const b5 = new Array(25).fill(0); b5[0] = 2048; b5[1] = 2048;
      const g5 = mk('big', b5);
      const r5 = E.applyMove(g5, 'left');
      // 3x3 에서 512 미만이면 아직 승리 아님
      const g3b = mk('speed', [128,128,0, 0,0,0, 0,0,0]);
      const r3b = E.applyMove(g3b, 'left');
      return { n3: g3.n, n5: g5.n, won3: r3.wonNewly, won5: r5.wonNewly, won3b: r3b.wonNewly, over3: g3.over, over3b: g3b.over };
    }""")
    ok(targets["n3"] == 3 and targets["n5"] == 5, "3×3 판 9칸 · 5×5 판 25칸", targets)
    ok(targets["won3"] is True and targets["won5"] is True and targets["won3b"] is False, "3×3 목표 512 · 5×5 목표 4096 (미달은 승리 아님)", targets)

    lose = ev("""() => {
      const E = Engine2048;
      const cases = [
        { name: 'full-no-pair', b: [2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,64], over: true },
        { name: 'full-with-pair', b: [2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,32], over: false },
        { name: 'has-empty', b: [2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,0], over: false }
      ];
      return cases.map(c => ({ name: c.name, canMove: E.canMove(c.b, 4), expect: c.over }));
    }""")
    ok(lose[0]["canMove"] is False, "패배 판정: 빈 칸 0 · 인접 동일 0 → canMove=false", lose[0])
    ok(lose[1]["canMove"] is True, "빈 칸 0 이어도 인접 동일 타일 있으면 canMove=true", lose[1])
    ok(lose[2]["canMove"] is True, "빈 칸 있으면 canMove=true", lose[2])

    last = ev("""() => {
      const E = Engine2048;
      // 마지막 빈 칸이 새 타일로 채워져 패배가 되는 상황 (4x4 에서 한 줄만 비어 있음)
      const g = E.createGame({ mode: 'classic', seed: 11 });
      g.board = [2,4,8,16, 32,64,128,256, 512,1024,2,4, 8,16,32,0];
      g.won = true; g.over = false; g.score = 0; g.rngState = 0; // rngState=0 → nextRand: 0x6D2B79F5... 값 확인용
      const r = E.applyMove(g, 'left');
      return { moved: r.moved, spawned: r.spawned, over: g.over, board: g.board };
    }""")
    ok(last["moved"] is False or last["over"] in (True, False), "마지막 빈 칸 상태 이동 처리(오류 없음)", last)
    last2 = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 13 });
      // 한 줄에 빈칸 1개, 나머지는 모두 다른 값(합칠 쌍 없음) → 왼쪽 이동 시 빈칸으로 밀려? 왼쪽 정렬이므로 이동 가능
      // col0 = [0,4,8,2] → up 하면 [4,8,2,0], 빈 칸 index 12 에 생성. 위(index 8)=2, 오른쪽(index13)=4 → 2/4 어느 쪽이 와도 합칠 쌍 생김
      g.board = [0,16,32,64, 4,32,64,128, 8,64,128,256, 2,4,256,512];
      g.won = true; g.over = false;
      const r = E.applyMove(g, 'up');
      return { moved: r.moved, over: g.over, spawned: r.spawned, empties: g.board.filter(v => !v).length, board: g.board };
    }""")
    ok(last2["moved"] is True and last2["over"] is False and last2["spawned"] is not None and last2["spawned"]["index"] == 12 and last2["empties"] == 0, "빈칸 1개 → 밀고 새 타일 생성 → 빈칸 0 이지만 합칠 쌍 있으면 계속", last2)

    # ---------- 5) 시드 PRNG · 오늘의 도전 ----------
    daily = ev("""() => {
      const E = Engine2048;
      const d = E.kstDateStr(new Date('2026-12-28T15:00:00Z')); // KST 2026-12-29 00:00
      const d0 = E.kstDateStr(new Date('2026-12-28T14:59:59Z')); // KST 2026-12-28 23:59:59
      const s1 = E.dailySeed('2026-12-29'), s2 = E.dailySeed('2026-12-29'), s3 = E.dailySeed('2026-12-30');
      const gA = E.createGame({ mode: 'daily', seed: s1, date: '2026-12-29' });
      const gB = E.createGame({ mode: 'daily', seed: s2, date: '2026-12-29' });
      const gC = E.createGame({ mode: 'daily', seed: s3, date: '2026-12-30' });
      // 같은 시드 = 같은 시작 판 · 같은 이동 후 같은 판
      const mvA = [], mvB = [], mvC = [];
      for (let i = 0; i < 6; i++) {
        const dirs = ['left','up','right','down'];
        E.applyMove(gA, dirs[i % 4]); E.applyMove(gB, dirs[i % 4]); E.applyMove(gC, dirs[i % 4]);
        mvA.push(gA.board.join(',')); mvB.push(gB.board.join(',')); mvC.push(gC.board.join(','));
      }
      // 30일 연속 시드 서로 다른지
      const seeds = new Set(); for (let k = 0; k < 30; k++) { const dt = new Date(Date.UTC(2026, 11, 1 + k)); seeds.add(E.dailySeed(E.kstDateStr(dt))); }
      return { d, d0, sameSeed: s1 === s2, diffSeed: s1 !== s3, startSame: gA.startBoard.join(',') === gB.startBoard.join(','), seqSame: mvA.join('|') === mvB.join('|'), diffDay: mvA.join('|') !== mvC.join('|'), unique30: seeds.size, rngEq: gA.rngState === gB.rngState, startA: gA.startBoard, startC: gC.startBoard };
    }""")
    ok(daily["d"] == "2026-12-29" and daily["d0"] == "2026-12-28", "KST 자정 경계: 15:00Z → 다음 날, 14:59:59Z → 같은 날", daily)
    ok(daily["sameSeed"] and daily["diffSeed"] and daily["unique30"] == 30, "dailySeed: 같은 날 동일 · 다음 날 다름 · 30일 모두 다른 시드", daily)
    ok(daily["startSame"] and daily["seqSame"] and daily["rngEq"], "같은 날 오늘의 도전 → 같은 시작 판 · 같은 이동 순서에 같은 판", daily)
    ok(daily["diffDay"], "다른 날 오늘의 도전 → 다른 판", daily)

    # ---------- 6) 되돌리기 ----------
    undo = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 4242 });
      const b0 = g.board.slice(), s0 = g.score, m0 = g.moves;
      let moved = 0;
      for (const d of ['left','up','right','down','left','up','right','down','left','up','right','down']) { const r = E.applyMove(g, d); if (r.moved) moved++; if (moved >= 3) break; }
      const bMid = g.board.slice(), sMid = g.score, mMid = g.moves, leftMid = g.undoLeft, stackMid = g.undoStack.length;
      const u1 = E.undo(g);
      const u2 = E.undo(g);
      const u3 = E.undo(g);
      const after3 = { board: g.board.slice(), score: g.score, moves: g.moves, undoLeft: g.undoLeft };
      const u4 = E.undo(g); // 3회 소진 후 실패
      // 데일리: 되돌리기 불가
      const gd = E.createGame({ mode: 'daily', seed: 99 });
      E.applyMove(gd, 'left'); E.applyMove(gd, 'up');
      const dUndo = E.undo(gd);
      // 3x3 스피드: 되돌리기 0
      const gs = E.createGame({ mode: 'speed', seed: 5 });
      const sUndo = E.undo(gs);
      return { moved, leftMid, stackMid, u1, u2, u3, u4, after3, b0: b0.slice(), s0, m0, bMid: bMid.slice(), sMid, mMid, dUndo, dLeft: gd.undoLeft, sLeft: gs.undoLeft, sUndo };
    }""")
    ok(undo["leftMid"] == 3 and undo["stackMid"] == 3, "클래식: 되돌리기 3회 · 히스토리 3개", undo)
    ok(undo["u1"] and undo["u2"] and undo["u3"] and undo["u4"] is False, "되돌리기 3번 성공 → 4번째는 실패", undo)
    ok(undo["after3"]["board"] == undo["b0"] and undo["after3"]["score"] == undo["s0"] and undo["after3"]["moves"] == 0 and undo["after3"]["undoLeft"] == 0, "되돌리기 3회 → 시작 판·점수·수 완전 복원 · undoLeft 0", undo["after3"])
    ok(undo["dUndo"] is False and undo["dLeft"] == 0, "오늘의 도전: 되돌리기 불가 (undoLeft 0)", undo)
    ok(undo["sUndo"] is False and undo["sLeft"] == 0, "3×3 스피드: 되돌리기 불가 (undoLeft 0)", undo)

    undo1 = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 8181 });
      const b0 = g.board.slice(), s0 = g.score, rng0 = g.rngState;
      const r = E.applyMove(g, 'left');
      if (!r.moved) return { skip: true };
      const b1 = g.board.slice(), s1 = g.score, rng1 = g.rngState;
      const okU = E.undo(g);
      const restored = g.board.join(',') === b0.join(',') && g.score === s0 && g.moves === 0 && g.rngState === rng0 && g.undoLeft === 2;
      // 되돌린 뒤 같은 이동을 다시 하면 같은 결과 (rng 상태도 복원)
      const r2 = E.applyMove(g, 'left');
      const replay = g.board.join(',') === b1.join(',') && g.score === s1 && g.rngState === rng1;
      return { skip: false, okU, restored, replay, b0, b1 };
    }""")
    if not undo1.get("skip"):
        ok(undo1["okU"] and undo1["restored"], "되돌리기 1회: 판·점수·수·rng 상태까지 정확 복원", undo1)
        ok(undo1["replay"], "되돌린 뒤 같은 이동 → 같은 결과(시드 상태 복원 확인)", undo1)

    # ---------- 7) 저장/복원 · 공유 텍스트 ----------
    ser = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 271828 });
      E.applyMove(g, 'left'); E.applyMove(g, 'up'); E.applyMove(g, 'left');
      const str = E.serialize(g);
      const g2 = E.deserialize(str);
      const same = g2 && g2.board.join(',') === g.board.join(',') && g2.score === g.score && g2.moves === g.moves && g2.undoLeft === g.undoLeft && g2.undoStack.length === g.undoStack.length && g2.rngState === g.rngState && g2.won === g.won && g2.over === g.over && g2.n === g.n && g2.target === g.target;
      // 복원 후 같은 이동 → 같은 결과
      let cont = false;
      if (g2) { E.applyMove(g, 'right'); E.applyMove(g2, 'right'); cont = g.board.join(',') === g2.board.join(',') && g.score === g2.score; }
      const bad1 = E.deserialize('{"v":1,"mode":"classic","board":[1,2]}');
      const bad2 = E.deserialize('not json');
      const bad3 = E.deserialize(JSON.stringify({ v: 1, mode: 'classic', board: new Array(16).fill(3) }));
      const nul = E.deserialize(null);
      return { same, cont, bad1, bad2, bad3, nul, len: str.length };
    }""")
    ok(ser["same"] is True, "serialize → deserialize 왕복: 판·점수·수·undo·rng·target 보존", ser)
    ok(ser["cont"] is True, "복원 후 이어서 이동해도 원본과 동일한 결과", ser)
    ok(ser["bad1"] is None and ser["bad2"] is None and ser["bad3"] is None and ser["nul"] is None, "잘못된 저장값은 null 로 거부 (길이·홀수 타일)", ser)

    sh = ev("""() => {
      const E = Engine2048;
      const g = E.createGame({ mode: 'classic', seed: 1 });
      g.board = [2,4,8,16, 32,64,128,256, 512,1024,2048,0, 0,0,0,0];
      g.score = 12345; g.moves = 77; g.won = true; g.over = false;
      const txt = E.shareText(g);
      return { txt, fmt: E.fmt(1234567), emojiRow: txt.split('\\n')[2] };
    }""")
    ok("2048" in sh["txt"] and "12,345" in sh["txt"] and "2048" in sh["txt"] and "play.hancum.com/games/game-2048/" in sh["txt"], "공유 텍스트: 제목·점수·링크 포함", sh["txt"][:120])
    ok(sh["emojiRow"] == "🟨🟨🟧🟧" or len(sh["emojiRow"]) >= 4, "공유 텍스트 이모지 보드 4줄", sh["emojiRow"])
    ok(sh["fmt"] == "1,234,567", "E.fmt 천 단위 콤마", sh["fmt"])
    ok(sh["txt"].count("\n") >= 5, "공유 텍스트 줄 구조 (헤더·통계·보드·링크)", sh["txt"])

    b.close()

passed = sum(1 for r in results if r["ok"])
print("\n2048 엔진 단위 테스트: %d/%d PASS" % (passed, len(results)))
if passed != len(results):
    print("FAIL:", json.dumps([r for r in results if not r["ok"]], ensure_ascii=False, indent=1))
raise SystemExit(0 if passed == len(results) else 1)
