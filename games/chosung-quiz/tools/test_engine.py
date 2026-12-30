#!/usr/bin/env python3
"""초성퀴즈 규칙 엔진 단위 테스트 (Playwright Chromium 위에서 js/words.js + js/engine.js 실행)

사용: python3 games/chosung-quiz/tools/test_engine.py
"""
import os, sys, json, unicodedata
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

    loaded = ev("""() => ({ e: !!window.ChosungEngine, w: !!window.ChosungWords,
        raw: (ChosungWords.RAW||[]).length, cats: Object.keys(ChosungWords.CATS||{}).length })""")
    ok(loaded["e"] and loaded["w"], "words.js · engine.js 로드", loaded)
    ok(loaded["cats"] == 9, "카테고리 9종 (음식·동물·과일·채소·물건·장소·직업·스포츠·속담·사자성어)", loaded["cats"])
    ok(loaded["raw"] >= 320, "원본 단어 %d개 ≥ 320개" % loaded["raw"], loaded["raw"])

    # ---------- 1) 단어 풀 전수 검수 ----------
    audit = ev("""() => {
      const E = ChosungEngine, cats = Object.keys(ChosungWords.CATS);
      const pool = E.buildPool(ChosungWords.RAW);
      const out = { n: pool.length, raw: ChosungWords.RAW.length, badChar: [], dup: [], noHint: [], badCat: [],
                    shortW: [], csBad: [], csSet: {}, catCount: {}, longW: [], noSpaceOnly: [] };
      const seen = {}, csSeen = {};
      for (const it of pool) {
        if (seen[it.w]) out.dup.push(it.w); seen[it.w] = 1;
        if (!it.h || it.h.length < 4) out.noHint.push(it.w);
        if (cats.indexOf(it.c) < 0) out.badCat.push(it.w + ':' + it.c);
        if (it.length < 2) out.shortW.push(it.w);
        if (it.length > 15) out.longW.push(it.w);
        for (const ch of it.w) {
          const c = ch.charCodeAt(0);
          if (ch !== ' ' && !(c >= 0xAC00 && c <= 0xD7A3)) out.badChar.push(it.w + ':' + ch);
        }
        if (it.chosung.length !== it.length) out.csBad.push(it.w);
        for (const s of it.chosung) csSeen[s] = 1;
        out.catCount[it.c] = (out.catCount[it.c] || 0) + 1;
      }
      out.csSet = Object.keys(csSeen);
      out.rawValid = ChosungWords.RAW.length;
      return out;
    }""")
    ok(audit["n"] >= 320, "buildPool 단어 %d개 ≥ 320개" % audit["n"], audit["n"])
    ok(audit["n"] == audit["raw"], "모든 원본 단어가 풀에 포함됨 (%d/%d)" % (audit["n"], audit["raw"]), audit)
    ok(not audit["dup"], "중복 단어 0", audit["dup"])
    ok(not audit["noHint"], "모든 단어에 한 줄 뜻 힌트 있음", audit["noHint"])
    ok(not audit["badCat"], "모든 카테고리 정상", audit["badCat"])
    ok(not audit["badChar"], "모든 단어가 한글 음절(+속담 띄어쓰기)만 사용", audit["badChar"])
    ok(not audit["shortW"], "1글자 단어 없음 (2글자 이상)", audit["shortW"])
    ok(not audit["csBad"], "모든 단어 초성 길이 = 글자 수", audit["csBad"])
    ok(len(audit["csSet"]) == 19, "풀 전체에 19개 초성 모두 등장 (%d종)" % len(audit["csSet"]), audit["csSet"])
    for cat in ["음식", "동물", "과일·채소", "물건", "장소", "직업", "스포츠", "속담", "사자성어"]:
        ok(audit["catCount"].get(cat, 0) >= 15, "카테고리 '%s' %d개" % (cat, audit["catCount"].get(cat, 0)), audit["catCount"])

    # ---------- 2) 초성 추출: 19자음 · 쌍자음 · 공식 ----------
    cs = ev("""() => {
      const E = ChosungEngine;
      const samples = ['가','까','나','다','따','라','마','바','빠','사','싸','아','자','짜','차','카','타','파','하'];
      const mapped = samples.map(c => E.chosungOfChar(c));
      const round = samples.map(c => E.CHOSUNG[E.chosungIndex(c)]);
      const formula = E.chosungIndex('가') === 0 && E.chosungIndex('힣') === 18 &&
                      E.chosungIndex('김') === Math.floor((0xAE40 - 0xAC00) / 588);
      const word = E.pattern('김밥');
      const chosungChars = samples.map(c => String.fromCharCode(0xAC00 + E.chosungIndex(c) * 588));
      return { mapped, round, formula, word, unique: new Set(mapped).size,
               all19: E.CHOSUNG.length === 19, chosungChars,
               double: ['까치','딸기','빠르다','쏘기','짜장'].map(w => E.pattern(w).chosung),
               outOfRange: [E.chosungOfChar('a'), E.chosungOfChar('1'), E.chosungOfChar(' ')] };
    }""")
    ok(cs["all19"], "CHOSUNG 배열 19개", cs["all19"])
    ok(cs["mapped"] == ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"],
       "19개 대표 글자 → 19개 초성 정확 매핑 (ㄲㄸㅃㅆㅉ 보존)", cs["mapped"])
    ok(cs["unique"] == 19 and cs["round"] == cs["mapped"], "chosungIndex ↔ CHOSUNG 왕복 일치", cs["round"])
    ok(cs["formula"], "유니코드 공식 Math.floor((code-0xAC00)/588) 검증 (가=0, 힣=18, 김=0)", cs["formula"])
    ok(cs["word"]["chosung"] == "ㄱㅂ" and cs["word"]["length"] == 2, "김밥 → ㄱㅂ (2글자)", cs["word"])
    ok(cs["double"] == ["ㄲㅊ", "ㄸㄱ", "ㅃㄹㄷ", "ㅆㄱ", "ㅉㅈ"], "쌍자음 보존 (까치·딸기·빠르다·쏘기·짜장)", cs["double"])
    ok(cs["outOfRange"] == ["", "", ""], "한글 음절이 아니면 빈 초성", cs["outOfRange"])

    probe = unicodedata.normalize("NFD", "김밥")
    nfc_res = ev("""(nfd) => { const E = ChosungEngine; return { nfc: E.nfc(nfd), strip: E.stripWord(nfd), cs: E.pattern(nfd).chosung }; }""", probe)
    ok(nfc_res["nfc"] == "김밥" and nfc_res["strip"] == "김밥" and nfc_res["cs"] == "ㄱㅂ", "NFD 분해 입력 → NFC 정규화 후 ㄱㅂ", nfc_res)

    # ---------- 3) 속담(띄어쓰기) 패턴 ----------
    proverb = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const p = pool.find(x => x.w === '우물 안 개구리');
      const p2 = pool.find(x => x.w === '티끌 모아 태산');
      return { p: p && { cs: p.chosung, len: p.length, groups: p.groups.length, spaced: p.spaced, g0: p.groups[0].s },
               p2: p2 && { cs: p2.chosung, len: p2.length, groups: p2.groups.length } };
    }""")
    ok(proverb["p"]["cs"] == "ㅇㅁㅇㄱㄱㄹ" and proverb["p"]["len"] == 6 and proverb["p"]["groups"] == 3 and proverb["p"]["spaced"],
       "속담 '우물 안 개구리' → ㅇㅁㅇㄱㄱㄹ · 6자 · 3낱말", proverb["p"])
    ok(proverb["p"]["g0"] == "ㅇㅁ", "속담 첫 낱말 초성 'ㅇㅁ'", proverb["p"]["g0"])

    # ---------- 4) 모드별 풀 ----------
    modes = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const easy = E.poolForMode(pool, 'easy'), normal = E.poolForMode(pool, 'normal'), hard = E.poolForMode(pool, 'hard');
      return {
        easyN: easy.length, normalN: normal.length, hardN: hard.length, poolN: pool.length,
        easyOk: easy.every(x => x.length >= 2 && x.length <= 3 && ['음식','동물','과일·채소','물건'].indexOf(x.c) >= 0),
        normalNoSpecial: normal.every(x => x.c !== '속담' && x.c !== '사자성어'),
        normalHas: ['장소','직업','스포츠'].map(c => normal.some(x => x.c === c)),
        hardHasProverb: hard.some(x => x.c === '속담'), hardHasIdiom: hard.some(x => x.c === '사자성어'),
        hardAll: hard.length === pool.length,
        easy2to3: easy.every(x => x.length === 2 || x.length === 3)
      };
    }""")
    ok(modes["easyOk"] and modes["easy2to3"] and modes["easyN"] >= 100, "쉬움 풀: 2~3글자 · 음식·동물·과일/채소·물건만 (%d개)" % modes["easyN"], modes)
    ok(modes["normalNoSpecial"] and all(modes["normalHas"]) and modes["normalN"] >= 300, "보통 풀: 전 카테고리(장소·직업·스포츠 포함) · 속담/사자성어 제외 (%d개)" % modes["normalN"], modes)
    ok(modes["hardHasProverb"] and modes["hardHasIdiom"] and modes["hardAll"], "어려움 풀: 속담·사자성어 포함 전체 (%d개)" % modes["hardN"], modes)

    # ---------- 5) 중복 정답 인정 (같은 초성·글자 수) ----------
    dup = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const q = pool.find(x => x.w === '김밥');
      const accEasy = E.acceptFor(q, 'easy', pool);
      const accHard = E.acceptFor(q, 'hard', pool);
      const j = (inp, mode) => E.judge(inp, q, mode, pool);
      return {
        accEasy: accEasy, accHard: accHard,
        j_kimbap: j('김밥', 'easy'), j_gukbap: j('국밥', 'easy'), j_galbi: j('갈비', 'easy'),
        j_gabang_easy: j('가방', 'easy'), j_gabang_hard: j('가방', 'hard'),
        j_gibun: j('기분', 'easy'),
        whale: (() => { const qw = pool.find(x => x.w === '고래'); return { acc: E.acceptFor(qw, 'easy', pool), a: E.judge('기린', qw, 'easy', pool), b: E.judge('고래', qw, 'easy', pool) }; })()
      };
    }""")
    ok(set(dup["accEasy"]["alternates"]) >= {"국밥", "갈비"}, "음식 ㄱㅂ 김밥의 다른 정답에 국밥·갈비 포함", dup["accEasy"])
    ok("가방" not in dup["accEasy"]["alternates"], "쉬움(카테고리 공개)에서는 다른 카테고리 '가방'은 정답 아님", dup["accEasy"])
    ok(dup["j_kimbap"]["ok"] and not dup["j_kimbap"]["alt"], "김밥 입력 → 정답 (대표 정답)", dup["j_kimbap"])
    ok(dup["j_gukbap"]["ok"] and dup["j_gukbap"]["alt"] and dup["j_gukbap"]["primary"] == "김밥", "국밥 입력 → 정답 인정 + 대표 정답 김밥 안내", dup["j_gukbap"])
    ok(dup["j_galbi"]["ok"] and dup["j_galbi"]["alt"], "갈비 입력 → 정답 인정", dup["j_galbi"])
    ok(not dup["j_gabang_easy"]["ok"] and dup["j_gabang_easy"]["reason"] == "again", "쉬움에서 '가방' → '다시 생각해 보세요'", dup["j_gabang_easy"])
    ok(dup["j_gabang_hard"]["ok"], "어려움(카테고리 숨김)에서는 전체 풀 기준 → '가방'도 정답 인정", dup["j_gabang_hard"])
    ok(not dup["j_gibun"]["ok"] and dup["j_gibun"]["reason"] == "again" and dup["j_gibun"]["msg"] == "다시 생각해 보세요", "초성·글자 수는 맞지만 풀에 없는 '기분' → '다시 생각해 보세요'", dup["j_gibun"])
    ok(dup["whale"]["a"]["ok"] and dup["whale"]["b"]["ok"] and set(dup["whale"]["acc"]["alternates"]) >= {"기린"}, "동물 ㄱㄹ 고래·기린 모두 정답", dup["whale"])

    # ---------- 6) 입력 정규화 · 오답 사유 ----------
    wrong = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const q = pool.find(x => x.w === '김밥');
      const p = pool.find(x => x.w === '우물 안 개구리');
      const j = (inp, qq, mode) => E.judge(inp, qq || q, mode || 'easy', pool);
      return {
        space: j(' 김 밥 '), punct: j('김밥!'), num: j('김밥123'), mixed: j('김밥abc'),
        wrongCs: j('나비'), wrongLen: j('김'), short1: j('김치볶음'), jamo: j('ㄱㅂ'), empty: j(''), eng: j('abc'),
        proverbNoSpace: j('우물안개구리', p), proverbSpaced: j('우물 안 개구리', p), proverbPunct: j('우물, 안! 개구리?', p),
        proverbWrongLen: j('우물 개구리', p), proverbWrongCs: j('우산 안 개구리', p),
        ns: E.stripWord('  김 밥!! '), pat: E.pattern(' 김 밥 ')
      };
    }""")
    ok(wrong["space"]["ok"] and wrong["punct"]["ok"] and wrong["num"]["ok"] and wrong["mixed"]["ok"], "띄어쓰기·특수문자·숫자·영문 무시하고 정답 처리", wrong)
    ok(not wrong["wrongCs"]["ok"] and wrong["wrongCs"]["reason"] == "chosung" and wrong["wrongCs"]["msg"] == "초성이 달라요", "'나비' → '초성이 달라요'", wrong["wrongCs"])
    ok(not wrong["wrongLen"]["ok"] and wrong["wrongLen"]["reason"] == "length" and wrong["wrongLen"]["msg"] == "글자 수가 달라요", "'김' → '글자 수가 달라요'", wrong["wrongLen"])
    ok(not wrong["short1"]["ok"] and wrong["short1"]["reason"] == "length", "'김치볶음' → 글자 수 다름", wrong["short1"])
    ok(not wrong["jamo"]["ok"] and wrong["jamo"]["reason"] == "jamo", "'ㄱㅂ' 자모 입력 → 완성된 단어 안내", wrong["jamo"])
    ok(not wrong["empty"]["ok"] and wrong["empty"]["reason"] == "empty" and wrong["eng"]["reason"] == "empty", "빈 입력·영문만 → '한글 단어를 입력해 주세요'", wrong["empty"])
    ok(wrong["proverbNoSpace"]["ok"] and wrong["proverbSpaced"]["ok"] and wrong["proverbPunct"]["ok"], "속담: 띄어쓰기 유무·문장부호 무시하고 정답", wrong["proverbNoSpace"])
    ok(not wrong["proverbWrongLen"]["ok"] and wrong["proverbWrongLen"]["reason"] == "length", "속담 '우물 개구리' → 글자 수가 달라요", wrong["proverbWrongLen"])
    ok(not wrong["proverbWrongCs"]["ok"] and wrong["proverbWrongCs"]["reason"] == "chosung", "속담 '우산 안 개구리' → 초성이 달라요", wrong["proverbWrongCs"])
    ok(wrong["ns"] == "김밥" and wrong["pat"]["length"] == 2, "stripWord·pattern 이 띄어쓰기·특수문자 제거", wrong["ns"])

    # ---------- 7) 오늘의 5문제: 날짜 시드 결정성 ----------
    daily = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const run = d => E.pickDaily(pool, d).map(x => x.w);
      const a1 = run('2026-12-30'), a2 = run('2026-12-30'), b1 = run('2026-12-31'), c1 = run('2027-01-01');
      const pats = E.pickDaily(pool, '2026-12-30').map(x => x.chosung + '|' + x.length);
      const cats = E.pickDaily(pool, '2026-12-30').map(x => x.c);
      const special = cats.filter(c => c === '속담' || c === '사자성어').length;
      const many = {};
      let distinctDays = 0;
      for (let i = 0; i < 30; i++) {
        const d = '2027-01-' + String(i + 1).padStart(2, '0');
        const w = E.pickDaily(pool, d).map(x => x.w).join(',');
        if (!many[w]) { many[w] = 1; distinctDays++; }
      }
      const allInPool = a1.every(w => pool.some(x => x.w === w));
      return { a1, a2, b1, c1, pats, cats, special, len: a1.length, uniquePats: new Set(pats).size, distinctDays, allInPool,
               same: JSON.stringify(a1) === JSON.stringify(a2), diffDay: JSON.stringify(a1) !== JSON.stringify(b1) };
    }""")
    ok(daily["len"] == 5, "오늘의 5문제 → 5문제 출제", daily["len"])
    ok(daily["same"], "같은 날짜(2026-12-30) → 항상 같은 5문제", daily["a1"])
    ok(daily["diffDay"], "다른 날짜(12-30 vs 12-31) → 다른 문제", {"a": daily["a1"], "b": daily["b1"]})
    ok(daily["uniquePats"] == 5, "하루 5문제는 초성·글자 수 패턴이 서로 다름", daily["pats"])
    ok(daily["special"] <= 1, "속담·사자성어는 하루 최대 1문제", daily["cats"])
    ok(daily["allInPool"], "모든 문제가 풀 안의 단어", daily["a1"])
    ok(daily["distinctDays"] == 30, "30일 동안 매일 다른 조합 (%d/30일)" % daily["distinctDays"], daily["distinctDays"])
    print("    · 2026-12-30 오늘의 5문제:", " / ".join(daily["a1"]), "| 카테고리:", daily["cats"])

    # ---------- 8) kstDateStr (Asia/Seoul) ----------
    kst = ev("""() => {
      const E = ChosungEngine;
      return {
        a: E.kstDateStr(Date.parse('2026-12-30T00:00:00+09:00')),
        b: E.kstDateStr(Date.parse('2026-12-29T23:59:59+09:00')),
        c: E.kstDateStr(Date.parse('2026-12-29T15:00:00Z')),
        d: E.kstDateStr(Date.parse('2026-12-29T14:59:59Z')),
        e: E.kstDateStr(Date.parse('2026-12-30T23:59:59+09:00'))
      };
    }""")
    ok(kst["a"] == "2026-12-30" and kst["e"] == "2026-12-30" and kst["b"] == "2026-12-29", "KST 날짜: 00:00·23:59 모두 같은 날, 1초 전은 전날", kst)
    ok(kst["c"] == "2026-12-30" and kst["d"] == "2026-12-29", "UTC 15:00 = KST 자정 → 날짜가 바뀜", kst)

    # ---------- 9) 무작위 출제 ----------
    rnd = ev("""() => {
      const E = ChosungEngine, pool = E.buildPool(ChosungWords.RAW);
      const rng = E.mulberry32(12345);
      const a = E.pickRandom(pool, 'hard', 10, n => Math.floor(rng() * n)).map(x => x.w);
      const rng2 = E.mulberry32(12345);
      const b = E.pickRandom(pool, 'hard', 10, n => Math.floor(rng2() * n)).map(x => x.w);
      const qs = E.pickRandom(pool, 'easy', 10);
      const easyPool = E.poolForMode(pool, 'easy');
      const pats = qs.map(x => x.chosung + '|' + x.length);
      const counts = {};
      for (let i = 0; i < 25; i++) {
        const r = E.pickRandom(pool, 'normal', 10).map(x => x.w).join(',');
        counts[r] = (counts[r] || 0) + 1;
      }
      return { same: JSON.stringify(a) === JSON.stringify(b), a, easyN: qs.length, easyOk: qs.every(x => easyPool.indexOf(x) >= 0),
               uniquePats: new Set(pats).size, randomDistinct: Object.keys(counts).length };
    }""")
    ok(rnd["same"], "같은 시드 난수 → 같은 문제 순서 (결정적)", rnd["a"])
    ok(rnd["easyN"] == 10 and rnd["easyOk"], "쉬움 10문제 모두 쉬움 풀에서 출제", rnd)
    ok(rnd["uniquePats"] == 10, "한 판 10문제 초성·글자 수 패턴 중복 없음", rnd["uniquePats"])
    ok(rnd["randomDistinct"] >= 20, "무작위 출제 25판이 서로 다름 (%d종)" % rnd["randomDistinct"], rnd["randomDistinct"])

    # ---------- 10) 점수 · 스트릭 ----------
    sc = ev("""() => {
      const E = ChosungEngine;
      return { s0: E.scoreQuestion(100, 0), s1: E.scoreQuestion(100, 1), s2: E.scoreQuestion(100, 2), s3: E.scoreQuestion(100, 3), d: E.MODES.normal.base };
    }""")
    ok(sc["s0"] == 100 and sc["s1"] == 75 and sc["s2"] == 50 and sc["s3"] == 25 and sc["d"] == 100,
       "점수: 100점 기준 힌트 1개 -25 → 75, 2개 → 50, 3개 → 25 (최하 0)", sc)

    st = ev("""() => {
      const E = ChosungEngine;
      const s1 = E.updateDailyStreak(null, '2026-12-30');
      const s2 = E.updateDailyStreak(s1, '2026-12-30');
      const s3 = E.updateDailyStreak(s2, '2026-12-31');
      const s4 = E.updateDailyStreak(s3, '2027-01-03');
      return { s1, s2, s3, s4,
        effToday: E.effectiveStreak(s3, '2026-12-31'),
        effTomorrow: E.effectiveStreak(s3, '2027-01-01'),
        effAfterGap: E.effectiveStreak(s3, '2027-01-02'),
        effNone: E.effectiveStreak(null, '2026-12-30'),
        diff: E.dayDiff('2026-12-30', '2026-12-31') };
    }""")
    ok(st["s1"]["streak"] == 1 and st["s1"]["isNew"], "첫 완료 → 연속 1일", st["s1"])
    ok(st["s2"]["streak"] == 1 and st["s2"]["sameDay"] and not st["s2"]["isNew"], "같은 날 다시 완료 → 스트릭 유지(증가 없음)", st["s2"])
    ok(st["s3"]["streak"] == 2 and st["s3"]["gap"] == 1, "다음 날 완료 → 연속 2일", st["s3"])
    ok(st["s4"]["streak"] == 1, "3일 걸러 완료 → 연속 1일로 리셋", st["s4"])
    ok(st["effToday"] == 2 and st["effTomorrow"] == 2 and st["effAfterGap"] == 0 and st["effNone"] == 0,
       "effectiveStreak: 오늘/어제까지 유지, 이틀 지나면 0", st)

    # ---------- 11) 모드 정의 ----------
    md = ev("""() => {
      const M = ChosungEngine.MODES;
      return { keys: Object.keys(M), counts: Object.keys(M).map(k => M[k].count), times: Object.keys(M).map(k => M[k].time),
               showCat: Object.keys(M).map(k => M[k].showCat) };
    }""")
    ok(md["keys"] == ["daily", "easy", "normal", "hard"], "모드 4종: daily·easy·normal·hard", md["keys"])
    ok(md["counts"] == [5, 10, 10, 10], "문제 수: 오늘의 5문제=5 · 나머지 10", md["counts"])
    ok(md["times"] == [0, 0, 30, 20], "타이머: 오늘/쉬움 없음 · 보통 30초 · 어려움 20초", md["times"])
    ok(md["showCat"] == [True, True, True, False], "카테고리 공개: 어려움만 숨김", md["showCat"])

    b.close()

n_pass = sum(1 for r in results if r["ok"])
n_fail = len(results) - n_pass
print("\n== 초성퀴즈 단위 테스트: %d PASS / %d FAIL (총 %d) ==" % (n_pass, n_fail, len(results)))
sys.exit(0 if n_fail == 0 else 1)
