#!/usr/bin/env python3
"""숫자 야구 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/engine.js 실행)

사용: python3 games/number-baseball/tools/test_engine.py
"""
import os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
JS = os.path.join(os.path.dirname(HERE), "js")
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}

results = []


def ok(cond, name, detail=""):
    results.append({"ok": bool(cond), "name": name, "detail": "" if cond else str(detail)})
    print(("  [PASS] " if cond else "  [FAIL] ") + name + ((" — " + str(detail)) if (not cond and detail != "") else ""))


with sync_playwright() as p:
    b = p.chromium.launch(env=ENV)
    pg = b.new_page()
    pg.goto("about:blank")
    pg.add_script_tag(path=os.path.join(JS, "engine.js"))
    ev = pg.evaluate

    # ---------- 1) 로드 ----------
    loaded = ev("() => ({ e: !!window.NBEngine, keys: Object.keys(window.NBEngine||{}).length })")
    ok(loaded["e"] and loaded["keys"] >= 20, "engine.js 로드 (window.NBEngine, %d개 내보내기)" % loaded["keys"], loaded)

    # ---------- 2) 4모드 상수 ----------
    modes = ev("""() => { const M = NBEngine.MODES; const o = {}; for (const k in M) o[k] = { name: M[k].name, digits: M[k].digits, tries: M[k].tries, timed: M[k].timed, daily: M[k].daily }; return o; }""")
    ok(set(modes.keys()) == {"three", "four", "daily", "timed"}, "모드 4종: three·four·daily·timed", list(modes.keys()))
    ok(modes["three"]["digits"] == 3 and modes["three"]["tries"] == 9 and modes["three"]["timed"] == 0, "3자리 = 3자리 · 9회", modes["three"])
    ok(modes["four"]["digits"] == 4 and modes["four"]["tries"] == 10, "4자리 = 4자리 · 10회", modes["four"])
    ok(modes["daily"]["digits"] == 4 and modes["daily"]["daily"] is True and modes["daily"]["tries"] == 10, "오늘의 숫자 = 날짜 고정 4자리 · 10회", modes["daily"])
    ok(modes["timed"]["digits"] == 3 and modes["timed"]["timed"] == 120 and modes["timed"]["tries"] == 0, "타임어택 = 3자리 · 120초 · 무제한 시도", modes["timed"])

    # ---------- 3) evaluateGuess 판정 ----------
    eg = ev("""() => {
      const E = NBEngine.evaluateGuess;
      const cases = [['472','472'],['472','742'],['472','123'],['472','034'],['472','901'],['012','012'],['012','120'],['012','345'],['908','978']];
      const out = {}; for (const [s,g] of cases) out[s+'|'+g] = E(s,g);
      return { out, bad: E('472','47') };
    }""")
    o = eg["out"]
    ok(o["472|472"] == {"strikes": 3, "balls": 0, "outs": 0, "out": False}, "정답 472 vs 472 → 3S 0B (out=false)", o["472|472"])
    ok(o["472|742"]["strikes"] == 1 and o["472|742"]["balls"] == 2 and o["472|742"]["out"] is False, "472 vs 742 → 1S 2B", o["472|742"])
    ok(o["472|123"]["strikes"] == 0 and o["472|123"]["balls"] == 1 and o["472|123"]["outs"] == 2, "472 vs 123 → 0S 1B (outs 2)", o["472|123"])
    ok(o["472|034"]["strikes"] == 0 and o["472|034"]["balls"] == 1, "472 vs 034 → 0S 1B (0은 없음·4만 볼)", o["472|034"])
    ok(o["472|901"] == {"strikes": 0, "balls": 0, "outs": 3, "out": True}, "472 vs 901 → OUT (out=true)", o["472|901"])
    ok(o["012|012"]["strikes"] == 3, "맨 앞자리 0 허용: 012 vs 012 → 3S", o["012|012"])
    ok(o["012|120"]["strikes"] == 0 and o["012|120"]["balls"] == 3, "012 vs 120 → 0S 3B", o["012|120"])
    ok(o["908|978"]["strikes"] == 2 and o["908|978"]["balls"] == 0 and o["908|978"]["outs"] == 1, "908 vs 978 → 2S 0B (outs 1)", o["908|978"])
    ok(eg["bad"] is None, "길이가 다르면 evaluateGuess → null", eg["bad"])

    # ---------- 4) classifyDigit ----------
    cd = ev("""() => { const C = NBEngine.classifyDigit; const s='472', g='742';
      return [C(s,g,0), C(s,g,1), C(s,g,2), C(s,'901',0), C(s,'901',1), C(s,'901',2)]; }""")
    ok(cd == ["b", "b", "s", "o", "o", "o"], "classifyDigit: 742=볼·볼·스트라이크 · 901=아웃·아웃·아웃", cd)

    # ---------- 5) validateGuess ----------
    vg = ev("""() => { const V = NBEngine.validateGuess;
      return { a: V('012', 3), b: V('12', 3), c: V('112', 3), d: V('12a', 3), e: V('', 3), f: V('0123', 4), g: V('0123', 3), h: V('987', 3) }; }""")
    ok(vg["a"] == {"ok": True, "reason": ""}, "validateGuess('012', 3) → ok (앞자리 0 허용)", vg["a"])
    ok(vg["b"]["ok"] is False and vg["b"]["reason"] == "len", "validateGuess('12', 3) → len", vg["b"])
    ok(vg["c"]["ok"] is False and vg["c"]["reason"] == "dup", "validateGuess('112', 3) → dup (중복 불가)", vg["c"])
    ok(vg["d"]["ok"] is False and vg["d"]["reason"] == "bad", "validateGuess('12a', 3) → bad", vg["d"])
    ok(vg["e"]["ok"] is False and vg["e"]["reason"] == "empty", "validateGuess('', 3) → empty", vg["e"])
    ok(vg["f"]["ok"] is True and vg["g"]["reason"] == "len" and vg["h"]["ok"] is True, "4자리 검증 · 길이 불일치 거부", vg)

    # ---------- 6) 전체 후보 순열 ----------
    cands = ev("""() => {
      const A = NBEngine.allCandidates;
      const c3 = A(3), c4 = A(4);
      const uniq = a => new Set(a).size === a.length;
      const dupFree = a => a.every(s => new Set(s).size === s.length);
      const allDigits = a => a.every(s => /^[0-9]+$/.test(s));
      return { n3: c3.length, n4: c4.length, u3: uniq(c3), u4: uniq(c4), d3: dupFree(c3), d4: dupFree(c4), g3: allDigits(c3), g4: allDigits(c4),
               h3: c3.indexOf('012') >= 0, b3: c3.indexOf('001') >= 0, h4: c4.indexOf('0123') >= 0, same: A(3) === c3,
               len3: c3.every(s => s.length === 3), len4: c4.every(s => s.length === 4) };
    }""")
    ok(cands["n3"] == 720 and cands["n4"] == 5040, "후보 전체: 3자리 720가지 · 4자리 5,040가지", {"n3": cands["n3"], "n4": cands["n4"]})
    ok(cands["u3"] and cands["u4"] and cands["d3"] and cands["d4"] and cands["g3"] and cands["g4"], "모든 후보가 중복 없는 숫자열 · 유일", cands)
    ok(cands["h3"] and not cands["b3"] and cands["h4"], "후보에 '012' 포함 · '001'(중복) 제외 · '0123' 포함", cands)
    ok(cands["same"] and cands["len3"] and cands["len4"], "allCandidates 메모이즈(같은 배열) · 길이 정확", cands)

    # ---------- 7) 남은 후보 수 (독립 구현과 대조) ----------
    cnt = ev("""() => {
      const N = NBEngine;
      function brute(history, digits) {
        const res = [];
        (function rec(pre) {
          if (pre.length === digits) { res.push(pre); return; }
          for (let d = 0; d <= 9; d++) if (pre.indexOf(String(d)) < 0) rec(pre + d);
        })('');
        const ev2 = (s, g) => { let st = 0, b = 0; for (let i = 0; i < s.length; i++) { if (s[i] === g[i]) st++; else if (s.indexOf(g[i]) >= 0) b++; } return { st, b }; };
        return res.filter(c => history.every(h => { const r = ev2(c, h.guess); return r.st === h.strikes && r.b === h.balls; })).length;
      }
      const mk = (secret, guesses) => guesses.map(g => { const r = N.evaluateGuess(secret, g); return { guess: g, strikes: r.strikes, balls: r.balls }; });
      const h1 = mk('472', ['901']);
      const h2 = mk('472', ['901', '123']);
      const h3 = mk('472', ['901', '123', '742']);
      const h4 = mk('472', ['472']);
      const d4 = mk('4732', ['9018', '1234']);
      const d4b = mk('4732', ['4732']);
      const rem3 = N.remainingCandidates(h3, 3);
      const out = {
        init3: N.countCandidates([], 3), init4: N.countCandidates([], 4),
        out1: N.countCandidates(h1, 3), b1: brute(h1, 3),
        out2: N.countCandidates(h2, 3), b2: brute(h2, 3),
        out3: N.countCandidates(h3, 3), b3: brute(h3, 3),
        out4: N.countCandidates(h4, 3),
        d4: N.countCandidates(d4, 4), d4b: brute(d4, 4), d4win: N.countCandidates(d4b, 4),
        hasSecret: rem3.indexOf('472') >= 0, mono: [N.countCandidates([], 3), N.countCandidates(h1, 3), N.countCandidates(h2, 3), N.countCandidates(h3, 3)],
        remLen: rem3.length
      };
      return out;
    }""")
    ok(cnt["init3"] == 720 and cnt["init4"] == 5040, "기록 없음: 후보 720 / 5,040", cnt)
    ok(cnt["out1"] == cnt["b1"] == 210, "3자리 OUT 1회 → 후보 210 (독립 계산 일치)", {"out": cnt["out1"], "brute": cnt["b1"]})
    ok(cnt["out2"] == cnt["b2"] and cnt["out3"] == cnt["b3"], "3자리 2·3회 기록 → 독립 계산과 일치 (%d, %d)" % (cnt["out2"], cnt["out3"]), cnt)
    ok(cnt["out4"] == 1 and cnt["hasSecret"] and cnt["remLen"] == cnt["out3"], "3S 기록 → 후보 1 · 남은 후보에 정답 포함 · 남은 후보 길이 = 후보 수", {"out4": cnt["out4"], "rem": cnt["remLen"]})
    ok(cnt["d4"] == cnt["d4b"] and cnt["d4"] < 5040 and cnt["d4"] > 0, "4자리 2회 기록 후보 수 (%d) = 독립 계산 (%d)" % (cnt["d4"], cnt["d4b"]), cnt)
    ok(cnt["d4win"] == 1, "4자리 정답 기록 → 후보 1", cnt["d4win"])
    ok(cnt["mono"][0] >= cnt["mono"][1] >= cnt["mono"][2] >= cnt["mono"][3], "기록이 쌓일수록 후보 수 단조 감소 %s" % cnt["mono"], cnt["mono"])

    # ---------- 8) randomSecret · 난수 ----------
    rs = ev("""() => {
      const R = NBEngine;
      const list = []; for (let i = 0; i < 500; i++) list.push(R.randomSecret(3));
      const valid = list.every(s => s.length === 3 && new Set(s).size === 3 && /^[0-9]{3}$/.test(s));
      const distinct = new Set(list).size;
      const firstDigits = new Set(list.map(s => s[0]));
      const r4 = []; for (let i = 0; i < 200; i++) r4.push(R.randomSecret(4));
      const valid4 = r4.every(s => s.length === 4 && new Set(s).size === 4);
      const rndA = R.seededInt(R.mulberry32(R.seedFromString('seed-A')));
      const rndB = R.seededInt(R.mulberry32(R.seedFromString('seed-A')));
      const rndC = R.seededInt(R.mulberry32(R.seedFromString('seed-B')));
      const a = R.randomSecret(4, rndA), b = R.randomSecret(4, rndB), c = R.randomSecret(4, rndC);
      return { valid, distinct, firstDigits: firstDigits.size, valid4, a, b, c };
    }""")
    ok(rs["valid"] and rs["valid4"], "randomSecret 500회(3자리)·200회(4자리) 모두 중복 없는 숫자", rs)
    ok(rs["distinct"] >= 200, "3자리 500회 중 서로 다른 숫자 %d가지 (충분히 무작위)" % rs["distinct"], rs["distinct"])
    ok(rs["firstDigits"] >= 8, "맨 앞자리 0~9 고르게 등장 (%d종)" % rs["firstDigits"], rs["firstDigits"])
    ok(rs["a"] == rs["b"] and len(rs["a"]) == 4, "같은 시드 → 같은 비밀 숫자 (%s)" % rs["a"], rs)
    ok(rs["a"] != rs["c"], "다른 시드 → 다른 비밀 숫자 (%s vs %s)" % (rs["a"], rs["c"]), rs)

    # ---------- 9) 오늘의 숫자 (KST 날짜 시드) ----------
    daily = ev("""() => {
      const R = NBEngine;
      const d1 = R.dailySecret('2026-12-31'), d2 = R.dailySecret('2026-12-31'), d3 = R.dailySecret('2027-01-01');
      const uniq = new Set(); for (let i = 0; i < 30; i++) { const dt = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10); uniq.add(R.dailySecret(dt)); }
      const valid = [d1, d3].every(s => s.length === 4 && new Set(s).size === 4);
      return { d1, d2, d3, valid, distinct30: uniq.size,
        k1: R.kstDateStr(Date.UTC(2026, 11, 30, 15, 30)), k2: R.kstDateStr(Date.UTC(2026, 11, 31, 14, 59)), k3: R.kstDateStr(Date.UTC(2026, 11, 31, 15, 0)) };
    }""")
    ok(daily["d1"] == daily["d2"] and daily["valid"], "오늘의 숫자: 같은 날짜 → 같은 4자리 (%s) · 중복 없음" % daily["d1"], daily)
    ok(daily["d1"] != daily["d3"], "날짜가 다르면 다른 숫자 (%s vs %s)" % (daily["d1"], daily["d3"]), daily)
    ok(daily["distinct30"] >= 27, "30일 연속 날짜 → 서로 다른 숫자 %d가지" % daily["distinct30"], daily["distinct30"])
    ok(daily["k1"] == "2026-12-31" and daily["k2"] == "2026-12-31" and daily["k3"] == "2027-01-01", "KST 날짜 경계: UTC 15:00 = KST 자정", daily)

    # ---------- 10) newSecret 모드별 ----------
    ns = ev("""() => { const R = NBEngine; const a = R.newSecret('daily', { now: Date.UTC(2026, 11, 30, 16, 0) }); return { a, expect: R.dailySecret('2026-12-31'), t: /^[0-9]{3}$/.test(R.newSecret('timed')), f: /^[0-9]{4}$/.test(R.newSecret('four')) }; }""")
    ok(ns["a"] == ns["expect"], "newSecret('daily') = KST 오늘 날짜 시드 4자리 (%s)" % ns["a"], ns)
    ok(ns["t"] and ns["f"], "newSecret('timed') 3자리 · newSecret('four') 4자리", ns)

    # ---------- 11) 별점 ----------
    st = ev("""() => { const S = NBEngine.starsFor;
      return {
        t: [1,3,4,6,7,9,10,0].map(n => S('three', n, 9, 0)),
        f: [1,4,5,7,8,10,11].map(n => S('four', n, 10, 0)),
        tm: [0,1,2,3,5,6,20].map(n => S('timed', 0, 0, n))
      }; }""")
    ok(st["t"] == [3, 3, 2, 2, 1, 1, 0, 0], "3자리(9회) 별점: 1~3회 ★★★ · 4~6회 ★★ · 7~9회 ★ · 실패 0", st["t"])
    ok(st["f"] == [3, 3, 2, 2, 1, 1, 0], "4자리(10회) 별점: 1~4회 ★★★ · 5~7회 ★★ · 8~10회 ★ · 실패 0", st["f"])
    ok(st["tm"] == [0, 1, 1, 2, 2, 3, 3], "타임어택 별점: 0판 0 · 1~2판 ★ · 3~5판 ★★ · 6판+ ★★★", st["tm"])

    # ---------- 12) 등급 제목 ----------
    tt = ev("""() => { const T = NBEngine.titleFor;
      return [T('three','won',3,0).title, T('three','won',2,0).title, T('three','won',1,0).title, T('three','lost',0,0).title, T('daily','lost',0,0).emoji, T('timed','timeup',3,7).title, T('timed','timeup',0,0).title]; }""")
    ok("천재" in tt[0] and "실력파" in tt[1] and "해냈어요" in tt[2] and "아쉬워요" in tt[3], "등급 제목: ★★★ 천재 추리왕 · ★★ 실력파 · ★ 해냈어요 · 실패 아쉬워요", tt)
    ok(tt[4] == "😵" and "전설" in tt[5] and "아쉬워요" in tt[6], "실패 이모지 😵 · 타임어택 7판=전설의 야구왕 · 0판=아쉬워요", tt)

    # ---------- 13) 공유 이모지 · 문구 ----------
    sh = ev("""() => {
      const R = NBEngine;
      const rows = [['472','472'],['472','742'],['472','123'],['472','901']].map(([s,g]) => R.shareEmojiRow(s, g));
      const hist = [{ guess: '901', strikes: 0, balls: 0 }, { guess: '742', strikes: 1, balls: 2 }, { guess: '472', strikes: 3, balls: 0 }];
      const win3 = R.buildShareText({ mode: 'three', modeName: '3자리', secret: '472', tries: 3, maxTries: 9, stars: 3, status: 'won', history: hist });
      const lose4 = R.buildShareText({ mode: 'four', modeName: '4자리', secret: '4732', tries: 10, maxTries: 10, stars: 0, status: 'lost', history: [] });
      const daily = R.buildShareText({ mode: 'daily', modeName: '오늘의 숫자', date: '2026-12-31', secret: '4732', tries: 4, maxTries: 10, stars: 3, status: 'won', history: [{ guess: '4732', strikes: 4, balls: 0 }] });
      const timed = R.buildShareText({ mode: 'timed', modeName: '타임어택 120초', solvedCount: 4, totalTries: 11, stars: 2, status: 'timeup', history: [] });
      return { rows, win3, lose4, daily, timed };
    }""")
    ok(sh["rows"] == ["🟩🟩🟩", "🟨🟨🟩", "⬜🟨⬜", "⬜⬜⬜"], "공유 이모지 줄: 🟩스트라이크 · 🟨볼 · ⬜아웃", sh["rows"])
    ok("숫자 야구 [3자리]" in sh["win3"] and "3회 만에 정답" in sh["win3"] and "★★★" in sh["win3"] and "🟨🟨🟩" in sh["win3"] and "play.hancum.com/games/number-baseball/" in sh["win3"], "3자리 성공 공유 문구: 헤더·시도·별점·이모지·링크", sh["win3"])
    ok("정답은 4732" in sh["lose4"] and "☆☆☆" in sh["lose4"], "실패 공유 문구: 정답 공개 + ☆☆☆", sh["lose4"][:60])
    ok("오늘의 숫자 2026-12-31" in sh["daily"] and "4732" not in sh["daily"] and "4회 만에 정답" in sh["daily"], "오늘의 숫자 공유: 날짜 표시 · 정답 숫자 비공개(스포일러 방지)", sh["daily"])
    ok("타임어택 120초" in sh["timed"] and "4판 정답" in sh["timed"] and "11번" in sh["timed"] and "★★☆" in sh["timed"], "타임어택 공유: 판 수·시도·별점", sh["timed"])

    # ---------- 14) 시계 표시 ----------
    fc = ev("() => [120, 119.2, 61, 59, 9, 0, -5].map(s => NBEngine.fmtClock(s))")
    ok(fc == ["2:00", "2:00", "1:01", "0:59", "0:09", "0:00", "0:00"], "fmtClock: 120→2:00 · 59→0:59 · 0→0:00", fc)

    b.close()

n_pass = sum(1 for r in results if r["ok"])
n_fail = len(results) - n_pass
print("\n== 숫자 야구 엔진 단위 테스트: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(results)))
for r in results:
    if not r["ok"]:
        print("  FAIL:", r["name"], "—", r["detail"])
sys.exit(0 if n_fail == 0 else 1)
