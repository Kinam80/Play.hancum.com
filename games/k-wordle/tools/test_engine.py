#!/usr/bin/env python3
"""한글 워들 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/words.js + js/engine.js 실행)

사용: python3 games/k-wordle/tools/test_engine.py
"""
import os, json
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
    pg.add_script_tag(path=os.path.join(JS, "words.js"))
    pg.add_script_tag(path=os.path.join(JS, "engine.js"))
    ev = pg.evaluate

    loaded = ev("() => ({ eng: !!window.KWordle && Object.keys(window.KWordle).length, pool: (window.KWordleWords || []).length })")
    ok(loaded["eng"] and loaded["eng"] >= 20, "engine.js 로드 (window.KWordle)", loaded)
    ok(loaded["pool"] >= 200, "정답 풀 200개 이상 (%d개)" % loaded["pool"], loaded["pool"])

    # ---------- 1) 정답 풀 전수 검증 ----------
    pool = ev("""() => {
      const W = KWordle, pool = W.POOL;
      const out = { total: pool.length, badLen: [], badWord: [], badDecomp: [], badCompose: [], noMeaning: [], dup: [], dupJamo: [], forbidden: [] };
      const seen = {}, seenJ = {};
      for (const it of pool) {
        const w = it.w, m = (it.m || '').trim();
        if (!m) out.noMeaning.push(w);
        if (seen[w]) out.dup.push(w); seen[w] = 1;
        if (w.length !== 2 || !/^[가-힣]{2}$/.test(w)) { out.badWord.push(w); continue; }
        const j = W.decompose(w);
        if (j.length !== 6) out.badDecomp.push([w, j.length, j.join('')]);
        const key = j.join('');
        if (seenJ[key]) out.dupJamo.push([w, seenJ[key]]); seenJ[key] = w;
        const back = W.compose(j);
        if (back !== w) out.badCompose.push([w, j.join(''), back]);
      }
      for (const f of ['구름', '하늘', '바다', '사람', '학교', '가방', '동요']) if (seen[f]) out.forbidden.push(f);
      const lens = {};
      for (const it of pool) { const n = W.decompose(it.w).length; lens[n] = (lens[n] || 0) + 1; }
      return Object.assign(out, { lens });
    }""")
    ok(pool["total"] >= 200, "정답 풀 개수 %d" % pool["total"], pool["total"])
    ok(not pool["badWord"] and not pool["dup"], "모든 단어 = 서로 다른 두 글자 한글 명사", pool["badWord"] + pool["dup"])
    ok(not pool["badDecomp"] and pool["lens"] == {"6": pool["total"]}, "전수 자모 분해: 모든 단어가 정확히 6칸 (오류 0개)", pool["badDecomp"][:6] or pool["lens"])
    ok(not pool["badCompose"], "전수 조합 왕복: 분해한 자모 6칸을 다시 조합하면 원래 단어 (오류 0개)", pool["badCompose"][:6])
    ok(not pool["noMeaning"], "모든 단어에 뜻 한 줄 있음", pool["noMeaning"])
    ok(not pool["dupJamo"], "자모 배열이 똑같은 중복 단어 없음", pool["dupJamo"])
    ok(not pool["forbidden"], "5칸 단어(구름·하늘 등)와 흔한 5칸 낱말 제외 확인", pool["forbidden"])

    # ---------- 2) 자모 분해 규칙 ----------
    dec = ev("""() => {
      const W = KWordle, d = (s) => W.decompose(s);
      const mk = (choIdx, jungIdx, jongIdx) => String.fromCharCode(0xAC00 + (choIdx * 21 + jungIdx) * 28 + (jongIdx || 0));
      const mj = (choIdx, jungIdx) => W.decomposeSyllable(mk(choIdx, jungIdx, 0));
      return {
        학생: d('학생'), 과일: d('과일'), 방석: d('방석'), 구름: d('구름'), 하늘: d('하늘'), 선물: d('선물'), 풍선: d('풍선'),
        겹모음: [mj(0, 9), mj(0, 10), mj(0, 11), mj(0, 14), mj(0, 15), mj(0, 16), mj(0, 19)], // 과 괘 괴 궈 궤 귀 긔
        // 닭 앉 않 읽 삶 넓 곬 핥 읊 싫 값 — JONG: 9ㄺ 5ㄵ 6ㄶ 10ㄻ 11ㄼ 12ㄽ 13ㄾ 14ㄿ 15ㅀ 18ㅄ
        겹받침: [mk(3,0,9), mk(11,0,5), mk(11,0,6), mk(11,20,9), mk(9,0,10), mk(2,4,11), mk(0,8,12), mk(18,0,13), mk(11,18,14), mk(9,20,15), mk(0,0,18)].map(c => W.decomposeSyllable(c)),
        쌍자음: [mk(1,0,0), mk(4,0,8), mk(8,0,21), mk(10,20,0), mk(13,0,0)].map(c => W.decomposeSyllable(c)), // 까 딸 빵 씨 짜
        단모음: [mk(0,1,0), mk(9,5,0), mk(11,3,0), mk(11,7,0)].map(c => W.decomposeSyllable(c)) // 개 세 얘 예
      };
    }""")
    ok(dec["학생"] == list("ㅎㅏㄱㅅㅐㅇ"), "학생 → ㅎㅏㄱㅅㅐㅇ", dec["학생"])
    ok(dec["과일"] == list("ㄱㅗㅏㅇㅣㄹ"), "과일 → ㄱㅗㅏㅇㅣㄹ (ㅘ = ㅗ+ㅏ)", dec["과일"])
    ok(dec["방석"] == list("ㅂㅏㅇㅅㅓㄱ"), "방석 → ㅂㅏㅇㅅㅓㄱ", dec["방석"])
    ok(len(dec["구름"]) == 5 and len(dec["하늘"]) == 5, "구름·하늘은 5칸 (풀에서 제외됨)", (dec["구름"], dec["하늘"]))
    ok(dec["선물"] == list("ㅅㅓㄴㅁㅜㄹ") and dec["풍선"] == list("ㅍㅜㅇㅅㅓㄴ"), "선물·풍선 → 6칸", (dec["선물"], dec["풍선"]))
    exp_v = [list("ㄱㅗㅏ"), list("ㄱㅗㅐ"), list("ㄱㅗㅣ"), list("ㄱㅜㅓ"), list("ㄱㅜㅔ"), list("ㄱㅜㅣ"), list("ㄱㅡㅣ")]
    ok(dec["겹모음"] == exp_v, "겹모음 7종 분해: ㅘ→ㅗㅏ · ㅙ→ㅗㅐ · ㅚ→ㅗㅣ · ㅝ→ㅜㅓ · ㅞ→ㅜㅔ · ㅟ→ㅜㅣ · ㅢ→ㅡㅣ", dec["겹모음"])
    exp_f = [list("ㄷㅏㄹㄱ"), list("ㅇㅏㄴㅈ"), list("ㅇㅏㄴㅎ"), list("ㅇㅣㄹㄱ"), list("ㅅㅏㄹㅁ"), list("ㄴㅓㄹㅂ"), list("ㄱㅗㄹㅅ"), list("ㅎㅏㄹㅌ"), list("ㅇㅡㄹㅍ"), list("ㅅㅣㄹㅎ"), list("ㄱㅏㅂㅅ")]
    ok(dec["겹받침"] == exp_f, "겹받침 11종 분해: 닭·앉·않·읽·삶·넓·곬·핥·읊·싫·값", dec["겹받침"])
    ok(dec["쌍자음"] == [list("ㄲㅏ"), list("ㄸㅏㄹ"), list("ㅃㅏㅇ"), list("ㅆㅣ"), list("ㅉㅏ")], "쌍자음 ㄲㄸㅃㅆㅉ은 1칸 유지", dec["쌍자음"])
    ok(dec["단모음"] == [list("ㄱㅐ"), list("ㅅㅔ"), list("ㅇㅒ"), list("ㅇㅖ")], "ㅐ·ㅔ·ㅒ·ㅖ는 1칸 유지", dec["단모음"])

    # ---------- 3) 중복 자모 2단계 판정 ----------
    jd = ev("""() => {
      const W = KWordle, J = (s) => Array.from(s);
      const cases = {
        // 정답 방석 / 입력 강산 → 🟨🟩🟩🟩⬜⬜
        bangsuk_gangsan: W.judge(J('ㅂㅏㅇㅅㅓㄱ'), J('ㄱㅏㅇㅅㅏㄴ')),
        exact: W.judge(J('ㅎㅏㄱㅅㅐㅇ'), J('ㅎㅏㄱㅅㅐㅇ')),
        allAbsent: W.judge(J('ㅎㅏㄱㅅㅐㅇ'), J('ㄲㄸㅃㅆㅉㅒ')),
        // 자답에 ㄱ 두 개, 추측에 ㄱ 두 개(한 자리 초록) + 나머지 하나는 노랑
        dupA: W.judge(J('ㄱㅏㄴㅁㅏㄴ'), J('ㅁㅏㄱㄱㅏㄴ')),
        // ㄱ 하나뿐인 정답에 추측이 ㄱ을 두 번 → 하나만 present
        dupB: W.judge(J('ㄱㅏㄴㄱㅏㅁ'), J('ㄱㅏㄴㅁㅏㄱ')),
        // 같은 자모 3개: 왼쪽부터 남은 개수만큼만 노랑
        dupC: W.judge(J('ㅏㅏㄱㄴㄷㄹ'), J('ㄱㅏㅏㅏㅏㅏ')),
        dupD: W.judge(J('ㄱㄴㄷㄹㅁㅂ'), J('ㄱㄱㄱㄱㄱㄱ')),
        // 전부 노랑 (자리만 다름)
        allPresent: W.judge(J('ㅎㅏㄱㅅㅐㅇ'), J('ㅅㅐㅇㅎㅏㄱ')),
        missing: W.judge(J('ㅂㅏㅇㅅㅓㄱ'), J('ㅂㅏㅇㅅㅓ'))
      };
      return cases;
    }""")
    ok(jd["bangsuk_gangsan"] == ["present", "correct", "correct", "correct", "absent", "absent"], "방석/강산 → 🟨🟩🟩🟩⬜⬜", jd["bangsuk_gangsan"])
    ok(jd["exact"] == ["correct"] * 6, "완전 일치 → 6칸 초록", jd["exact"])
    ok(jd["allAbsent"] == ["absent"] * 6, "전부 없음 → 6칸 회색", jd["allAbsent"])
    ok(jd["allPresent"] == ["present"] * 6, "자리만 다름 → 6칸 노랑", jd["allPresent"])
    ok(jd["dupA"] == ["present", "correct", "present", "absent", "correct", "correct"], "중복 자모: ㄱ·ㅁ 각 1개 → 노랑 두 개, 남은 ㄱ 하나는 회색", jd["dupA"])
    ok(jd["dupB"] == ["correct", "correct", "correct", "present", "correct", "present"], "중복 자모: 초록으로 쓴 ㄱ을 빼고 남은 ㄱ 하나만 노랑", jd["dupB"])
    ok(jd["dupC"] == ["present", "correct", "present", "absent", "absent", "absent"], "중복 자모: ㅏ 2개 중 1개는 자리 일치, 남은 1개만 노랑, 초과한 ㅏ는 회색", jd["dupC"])
    ok(jd["dupD"].count("correct") == 1 and jd["dupD"].count("absent") == 5, "정답 ㄱ 1개·입력 ㄱ 6개 → 초록 1개, 나머지 회색(중복 소진)", jd["dupD"])
    ok(jd["missing"] == ["correct"] * 5 + ["absent"], "5칸 입력도 안전하게 판정(배열 길이 기준)", jd["missing"])

    # ---------- 4) 조합 미리보기 ----------
    comp = ev("""() => {
      const W = KWordle;
      const J = (s) => Array.from(s);
      // 5000개 무작위 6칸 자모: 조합 결과가 두 글자 한글이면 다시 분해했을 때 원래 자모와 같아야 한다
      // 화면 두벌식 키보드로 누를 수 있는 자모 원자(겹모음·겹받침은 두 키를 눌러 만든다)
      const keys = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ','ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅛ','ㅜ','ㅠ','ㅡ','ㅣ'];
      let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      let twoSyl = 0, raw = 0, roundTripBad = 0, dupParse = 0;
      for (let k = 0; k < 5000; k++) {
        const arr = []; for (let i = 0; i < 6; i++) arr.push(keys[Math.floor(rnd() * keys.length)]);
        const out = W.compose(arr);
        if (/^[가-힣]{2}$/.test(out)) { twoSyl++; if (W.decompose(out).join('') !== arr.join('')) roundTripBad++; }
        else { raw++; }
        // 가능한 파싱 수 세기(직접): 2+4, 3+3, 4+2 각각 모두 유효한 경우가 2가지 이상이면 안 된다
      }
      return { twoSyl, raw, roundTripBad, dupParse,
        학생: W.compose(J('ㅎㅏㄱㅅㅐㅇ')),
        과일: W.compose(J('ㄱㅗㅏㅇㅣㄹ')),
        반쪽: W.compose(J('ㅎㅏㄱ')),
        빈칸: W.compose([]),
        잘못: W.compose(J('ㄱㄱㄱㄱㄱㄱ')),
        긴조합: W.compose(J('ㅎㅏㄱ')),
        관: W.compose(J('ㄱㅗㅏㄴㅅㅏㅇ')),  // 관 + 상? 4+2: 관상 → 6칸
        한글아닌: W.compose(J('ㅏㅏㅏㅏㅏㅏ'))
      };
    }""")
    ok(comp["학생"] == "학생", "조합 미리보기: ㅎㅏㄱㅅㅐㅇ → 학생", comp["학생"])
    ok(comp["과일"] == "과일", "조합 미리보기: ㄱㅗㅏㅇㅣㄹ → 과일 (겹모음 4칸+2칸)", comp["과일"])
    ok(comp["반쪽"] == "학", "3칸 입력 → 만들 수 있는 만큼 '학'", comp["반쪽"])
    ok(comp["빈칸"] == "", "빈 입력 → 빈 문자열", comp["빈칸"])
    ok(comp["잘못"] == "ㄱㄱㄱㄱㄱㄱ", "조합 불가(자음만) → 입력 자모 그대로 표시", comp["잘못"])
    ok(comp["관"] == "관상", "4칸+2칸 조합: ㄱㅗㅏㄴㅅㅏㅇ → 관상", comp["관"])
    ok(comp["한글아닌"] == "ㅏㅏㅏㅏㅏㅏ", "모음만 입력 → 그대로 표시", comp["한글아닌"])
    ok(comp["roundTripBad"] == 0 and comp["twoSyl"] > 20, "무작위 6칸 5000개: 조합된 두 글자를 다시 분해하면 원래 자모와 항상 일치 (%d개 조합)" % comp["twoSyl"], comp)

    # 파싱 유일성(2+4·3+3·4+2 중 유효 파싱 2개 이상 불가) — 엔진 내부 규칙로 확인
    uniq = ev("""() => {
      const W = KWordle;
      const CHO = W.CHO, JUNG = W.JUNG, JONG = W.JONG;
      const isSyl = (arr) => { const out = W.compose(arr); return /^[가-힣]$/.test(out) && W.decompose(out).join('') === arr.join(''); };
      // 엔진 compose 를 두 글자 파싱에만 쓰기 위해: 두 글자 파싱이 되는지 = compose 결과 길이 2 && 분해 일치
      const keys = ['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ','ㅈ','ㅎ','ㅏ','ㅓ','ㅗ','ㅜ','ㅡ','ㅣ','ㅐ','ㅔ'];
      let seed = 999; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      let both = 0;
      for (let k = 0; k < 4000; k++) {
        const arr = []; for (let i = 0; i < 6; i++) arr.push(keys[Math.floor(rnd() * keys.length)]);
        const s2 = isSyl(arr.slice(0,2)) && isSyl(arr.slice(2,6));
        const s3 = isSyl(arr.slice(0,3)) && isSyl(arr.slice(3,6));
        const s4 = isSyl(arr.slice(0,4)) && isSyl(arr.slice(4,6));
        if ((s2?1:0) + (s3?1:0) + (s4?1:0) > 1) both++;
      }
      return { both };
    }""")
    ok(uniq["both"] == 0, "6칸 자모의 두 글자 파싱(2+4·3+3·4+2)은 항상 최대 1가지 (미리보기 모호함 0)", uniq)

    # ---------- 5) 키보드 색 우선순위 · 어려움 규칙 · 힌트 ----------
    kb = ev("""() => {
      const W = KWordle, J = (s) => Array.from(s);
      const guesses = [J('ㅂㅏㅇㅅㅓㄱ'), J('ㄱㅏㅇㅅㅏㄴ')];
      const results = [W.judge(guesses[0], guesses[0]).map(() => 'absent'), W.judge(J('ㅂㅏㅇㅅㅓㄱ'), guesses[1])];
      // 1번째 줄은 전부 회색, 2번째 줄에서 ㅏㅇㅅ 초록, ㄱ 노랑 → ㅏㅇㅅ 은 초록이 우선
      results[0] = ['absent','absent','absent','absent','absent','absent'];
      return { kb: W.keyboardStatus(guesses, results), isWin1: W.isWin(['correct','correct','correct','correct','correct','correct']), isWin2: W.isWin(results[1]),
               hint1: W.hintFor('학생'), hint2: W.hintFor('과일'), hint3: W.hintFor('관리'), hint4: W.hintFor('화산') };
    }""")
    ok(kb["kb"]["ㅏ"] == "correct" and kb["kb"]["ㅇ"] == "correct" and kb["kb"]["ㅅ"] == "correct", "키보드 색: 초록 > 회색 우선순위", kb["kb"])
    ok(kb["kb"]["ㄱ"] == "present" and kb["kb"]["ㅂ"] == "absent", "키보드 색: 노랑/회색 반영", kb["kb"])
    ok(kb["isWin1"] is True and kb["isWin2"] is False, "isWin 판정", kb)
    ok(kb["hint1"] == "ㅎㅏ? · ㅅㅐ?" and kb["hint2"] == "ㄱㅗ? · ㅇㅣ?", "쉬움 힌트: 첫 글자·둘째 글자 초성+모음 (학생 → ㅎㅏ? · ㅅㅐ?)", (kb["hint1"], kb["hint2"]))
    ok(kb["hint3"] == "ㄱㅗ? · ㄹㅣ?" and kb["hint4"] == "ㅎㅗ? · ㅅㅏ?", "힌트: 겹모음은 첫 모음만, 4칸+2칸 단어도 정상", (kb["hint3"], kb["hint4"]))

    hard = ev("""() => {
      const W = KWordle, J = (s) => Array.from(s);
      const ans = J('ㅂㅏㅇㅅㅓㄱ'); // 방석
      const g1 = J('ㄱㅏㅇㅅㅏㄴ'); // 강산 → 🟨🟩🟩🟩⬜⬜
      const r1 = W.judge(ans, g1);
      return {
        r1,
        okExact: W.hardModeOk([g1], [r1], J('ㅂㅏㅇㅅㅓㄱ')),
        badPos: W.hardModeOk([g1], [r1], J('ㅂㅏㅅㅇㄱㅓ')),      // ㅇ·ㅅ 초록 자리(2·3)를 바꿈
        missPresent: W.hardModeOk([g1], [r1], J('ㅂㅏㅇㅅㅓㄴ')),  // 초록 자리는 지켰지만 ㄱ 노랑 누락
        another: W.hardModeOk([g1], [r1], J('ㄱㅏㅇㅅㅐㄱ')),     // ㄱ 포함·초록 자리 유지 → 통과
        empty: W.hardModeOk([], [], J('ㅎㅏㄱㅅㅐㅇ'))
      };
    }""")
    ok(hard["okExact"]["ok"] is True and hard["empty"]["ok"] is True, "어려움 규칙: 힌트 모두 지키면 통과", hard)
    ok(hard["badPos"]["ok"] is False and hard["badPos"]["why"] == "pos", "어려움 규칙: 초록 자리를 옮기면 거부", hard["badPos"])
    ok(hard["missPresent"]["ok"] is False and hard["missPresent"]["why"] == "need" and hard["missPresent"]["jamo"] == "ㄱ", "어려움 규칙: 노란 자모 누락 → 거부", hard["missPresent"])
    ok(hard["another"]["ok"] is True, "어려움 규칙: 초록 자리 유지 + 노랑 포함 → 통과", hard["another"])

    # ---------- 6) 날짜 시드 · 공유 텍스트 ----------
    dw = ev("""() => {
      const W = KWordle;
      const idx1 = W.dailyIndex('2026-12-29'), idx2 = W.dailyIndex('2026-12-29'), idx3 = W.dailyIndex('2026-12-30');
      const seen = new Set(); for (let k = 0; k < 365; k++) { const d = new Date(Date.UTC(2026, 0, 1 + k)); seen.add(W.dailyIndex(W.kstDateStr(d))); }
      const d1 = W.kstDateStr(new Date('2026-12-28T15:00:00Z')), d0 = W.kstDateStr(new Date('2026-12-28T14:59:59Z'));
      const w = W.dailyWord('2026-12-29');
      const g = [Array.from('ㅂㅏㅇㅅㅓㄱ'), Array.from('ㄱㅏㅇㅅㅏㄴ')];
      const res = [W.judge(g[0], g[0]), W.judge(g[0], g[1])];
      const share = W.shareText({ modeLabel: '오늘의 단어', date: '2026-12-29', results: res, won: false, tries: 6, contrast: false });
      const shareHC = W.shareText({ modeLabel: '연습 무제한', results: res, won: true, tries: 2, contrast: true });
      return { idx1, idx2, idx3, unique: seen.size, d1, d0, w, share, shareHC, poolLen: W.POOL.length };
    }""")
    ok(dw["idx1"] == dw["idx2"] and dw["idx1"] != dw["idx3"], "오늘의 단어 인덱스: 같은 날 동일 · 다음 날 다름", dw)
    ok(dw["unique"] >= 150, "365일 날짜 인덱스가 %d개 풀 전체에 고르게 분포 (서로 다른 인덱스 %d개)" % (258, dw["unique"]), dw["unique"])
    ok(dw["d1"] == "2026-12-29" and dw["d0"] == "2026-12-28", "KST 자정 경계", (dw["d1"], dw["d0"]))
    ok(dw["w"] and dw["w"]["w"] and len(dw["w"]["w"]) == 2, "오늘의 단어 반환", dw["w"])
    ok("한글 워들" in dw["share"] and "🟩🟩🟩🟩🟩🟩" in dw["share"] and "🟨🟩🟩🟩⬜⬜" in dw["share"] and "play.hancum.com/games/k-wordle/" in dw["share"], "공유 텍스트: 이모지 격자 + 링크", dw["share"])
    ok("🟦🟦🟦🟦🟦🟦" in dw["shareHC"] and "🟧🟦🟦🟦⬜⬜" in dw["shareHC"] and "2/6 성공" in dw["shareHC"], "고대비 공유: 🟦/🟧 격자 · 성공 표기", dw["shareHC"])

    b.close()

passed = sum(1 for r in results if r["ok"])
print("\n한글 워들 엔진 단위 테스트: %d/%d PASS" % (passed, len(results)))
if passed != len(results):
    print("FAIL:", json.dumps([r for r in results if not r["ok"]], ensure_ascii=False, indent=1))
raise SystemExit(0 if passed == len(results) else 1)
