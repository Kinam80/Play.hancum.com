#!/usr/bin/env python3
"""나사 풀기 퍼즐 — 스테이지 빚기(bake)

  python3 tools/bake-stages.py            # 빚고 → 검사하고 → js/stages.js 쓰기
  python3 tools/bake-stages.py --report   # 숫자만 보기 (파일 안 씀)

하는 일
  1. 스테이지마다 정해 둔 '판 구성'(층과 판 크기)을 놓는다. 자리는 0.5칸 격자 위에서
     골라, 같은 층 판끼리는 겹치지 않고 위층 판은 아래층 판을 덮도록(가림) 잡는다.
  2. 판마다 제 크기에 맞춘 한 칸 격자로 나사 자리를 만든다. 위층 판에 덮이는
     아래층 나사는 그대로 둔다 — 판이 떨어지면 드러난다.
  3. 색을 나눠 준다 — '위층 판부터 차례로 푸는 차례'에 3개씩 같은 색을 붙이고,
     그 색 순서가 곧 상자 순서다. 그대로 두면 아주 쉽기 때문에 몇 쌍을 맞바꿔
     임시 구멍을 쓰게 만든다(난이도 단계마다 맞바꾸는 횟수를 늘린다).
  4. 솔버(sj_rules.solve)로 100% 클리어 가능한지 확인한다. 못 풀면 자리·색을
     바꿔 가며 다시 빚는다.
  5. 통과한 판만 js/stages.js 로 쓴다. 푸는 차례(정답)도 함께 넣어 두어
     화면 검사(qa)가 그 차례를 실제로 눌러 클리어까지 가는지 볼 수 있게 한다.
"""

import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sj_rules as R

ROOT = os.path.dirname(HERE)

# 정답 차례가 임시 구멍을 몇 칸까지 쓰는지 — 5칸을 꽉 채우는 판은 한 번만 잘못
# 눌러도 막혀 버려서 맛보기로는 너무 빡빡하다. 4칸까지만 쓰는 판을 고른다.
MAX_TEMP_OK = 4

# 파스텔 나사 색 — 이름도 함께 (화면 색 점·접근성 문구에 쓴다)
PALETTE = [
    ("#E2554B", "빨강"),
    ("#3D7BD3", "파랑"),
    ("#E3A81F", "노랑"),
    ("#43A263", "초록"),
    ("#8A5FD4", "보라"),
    ("#E88238", "주황"),
    ("#25A8A8", "청록"),
    ("#DE6595", "분홍"),
]


def rect(layer, c0, r0, c1, r1):
    return {"layer": layer, "shape": "rect", "parts": [[c0, r0, c1, r1]]}


def lpl(layer, c0, r0):
    """L자 판 — 세로 한 칸 팔 + 아래로 누운 두 칸 팔 (3×3 칸)"""
    return {"layer": layer, "shape": "L",
            "parts": [[c0, r0, c0, r0 + 2], [c0 + 1, r0 + 2, c0 + 2, r0 + 2]]}


def circ(layer, c, r):
    return {"layer": layer, "shape": "circle", "circle": [c, r, R.CIRCLE_R]}


# 판 크기 → 칸 수 (가로×세로)
SHAPES = {
    "r2x2": (2, 2),
    "r3x2": (3, 2),
    "r2x3": (2, 3),
    "r3x3": (3, 3),
    "r4x2": (4, 2),
    "r5x2": (5, 2),
    "r4x3": (4, 3),
    "r5x3": (5, 3),
    "circ": (3, 3),      # 원은 지름 144 = 2.6칸 → 3칸 자리
    "L": (3, 3),
}

# 스테이지 구성 — (층, 판) 목록. 위층 판이 아래층을 덮어 '가림'이 생긴다.
STAGE_SPECS = [
    dict(n=1, title="첫 나사", level="쉬움", colors=[0, 1], swaps=0,
         tip="열린 상자와 같은 색 나사를 톡 누르면 상자로 날아가요",
         plan=[(0, "r3x2"), (0, "r3x2")]),
    dict(n=2, title="두 겹", level="쉬움", colors=[0, 2, 1], swaps=2,
         tip="판을 잡은 나사가 모두 빠지면 판이 아래로 떨어져요",
         plan=[(0, "r3x3"), (1, "r3x2")]),
    dict(n=3, title="긴 판", level="보통", colors=[0, 2, 1, 3], swaps=5,
         tip="맞는 상자가 없으면 아래 임시 구멍으로 내려가요",
         plan=[(0, "r4x2"), (1, "r3x2"), (1, "r2x2")]),
    dict(n=4, title="동그라미 판", level="보통", colors=[0, 3, 1, 4], swaps=8,
         tip="임시 구멍이 꽉 차기 전에 같은 색 상자를 열어 주세요",
         plan=[(0, "r4x2"), (1, "circ"), (1, "r3x2")]),
    dict(n=5, title="세 겹", level="보통", colors=[0, 2, 1, 3, 4], swaps=12,
         tip="위층 판부터 차례로 벗겨 내면 아래층이 드러나요",
         plan=[(0, "r4x3"), (1, "r3x2"), (2, "r2x2")]),
    dict(n=6, title="L자 판", level="어려움", colors=[0, 4, 2, 1, 3, 5], swaps=16,
         tip="L자 판은 두 팔에 나사가 나뉘어 있어요",
         plan=[(0, "r5x2"), (1, "L"), (1, "r3x2")]),
    dict(n=7, title="겹겹", level="어려움", colors=[0, 3, 1, 5, 2, 4], swaps=20,
         tip="나사를 뽑을 차례를 미리 생각해 보세요",
         plan=[(0, "r5x3"), (1, "r4x2"), (2, "circ"), (1, "r2x2")]),
    dict(n=8, title="마지막 판", level="어려움", colors=[0, 5, 2, 1, 6, 3, 7], swaps=24,
         tip="모든 판을 떨어뜨리면 완성!",
         plan=[(0, "r5x3"), (1, "r4x2"), (1, "r2x2"), (2, "r3x2")]),
]


# ---------------------------------------------------------------- 자리 놓기
def make_plate(kind, layer, c0, r0):
    if kind == "circ":
        return {"layer": layer, "shape": "circle", "circle": [c0 + 1.0, r0 + 1.0, R.CIRCLE_R]}
    if kind == "L":
        return lpl(layer, c0, r0)
    w, h = SHAPES[kind]
    return rect(layer, c0, r0, c0 + w - 1, r0 + h - 1)


def bbox_hit(a, b, gap=4):
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    return not (ax1 + gap < bx0 or bx1 + gap < ax0 or ay1 + gap < by0 or by1 + gap < ay0)


def plan_plates(spec, seed, tries=260):
    """판 자리 찾기 — 위층 판이 아래층 나사를 덮도록."""
    rnd = random.Random(seed * 7919 + spec["n"] * 131)
    plates = []
    for k, (layer, kind) in enumerate(spec["plan"]):
        w, h = SHAPES[kind]
        best, best_score = None, -1e9
        for _ in range(tries):
            c0 = round(rnd.uniform(-0.5, 6.5 - w + 0.5) * 2) / 2
            r0 = round(rnd.uniform(-0.5, 6.5 - h + 0.5) * 2) / 2
            plate = make_plate(kind, layer, c0, r0)
            bb = R.plate_bbox(plate)
            if bb[0] < -6 or bb[1] < -6 or bb[2] > 416 or bb[3] > 416:
                continue
            same = [p for p in plates if p["layer"] == layer]
            if any(bbox_hit(bb, R.plate_bbox(p), 8) for p in same):
                continue
            lower = [p for p in plates if p["layer"] < layer]
            cover = 0
            own = len(R.plate_screws(plate))
            if own < 4:
                continue
            if layer > 0:
                if not lower:
                    continue
                # 아래층 판의 나사 중 이 판이 덮는 수
                for p in lower:
                    for (x, y) in R.plate_screws(p):
                        if R.contains(plate, R.cell_x(x), R.cell_x(y), R.COVER_INSET):
                            cover += 1
                # 너무 다 덮으면 아래 판이 의미가 없다
                if cover < 2:
                    continue
            # 점수: 위층은 가림이 많을수록, 아래층은 판을 넓게 퍼뜨릴수록
            # 이미 놓인 판들 바깥으로 삐져나오는 만큼 판이 넓게 퍼진다
            grow = 0.0
            if plates:
                ex = [R.plate_bbox(p) for p in plates]
                cx0 = min(b[0] for b in ex); cy0 = min(b[1] for b in ex)
                cx1 = max(b[2] for b in ex); cy1 = max(b[3] for b in ex)
                grow = (max(0.0, bb[2] - cx1) + max(0.0, cx0 - bb[0]) +
                        max(0.0, bb[3] - cy1) + max(0.0, cy0 - bb[1]))
            if layer > 0:
                score = cover * 3.0 - abs(bb[0] - 30) * 0.01 + grow * 0.35
            else:
                score = 0.0
                for p in plates:
                    pb = R.plate_bbox(p)
                    score += min(120, math.hypot((bb[0] + bb[2]) / 2 - (pb[0] + pb[2]) / 2,
                                                 (bb[1] + bb[3]) / 2 - (pb[1] + pb[3]) / 2))
                score *= 0.05
                score += grow * 0.35
            score += rnd.random() * 0.8
            if score > best_score:
                best_score, best = score, plate
        if best is None:
            return None
        plates.append(best)
    return plates


def build_screws(plates):
    """판마다 제 크기에 맞춘 격자로 나사 자리를 만든다."""
    screws = []
    for pi, p in enumerate(plates):
        for (x, y) in R.plate_screws(p):
            screws.append({"x": x, "y": y, "plate": pi, "color": 0})
    screws.sort(key=lambda s: (s["y"], s["x"]))
    return trim_to_multiple(plates, screws)


def trim_to_multiple(plates, screws):
    """나사 수를 3의 배수로 맞춘다 — 나사가 가장 많은 판에서, 가려지지 않는
    (보이는) 나사 하나를 덜어 낸다. 판마다 나사는 최소 1개 남긴다."""
    while len(screws) % R.BOX_SLOTS:
        counts = {}
        for s in screws:
            counts[s["plate"]] = counts.get(s["plate"], 0) + 1
        cands = [s for s in screws if counts[s["plate"]] > 1]
        if not cands:
            break
        st = {"plates": plates, "screws": screws, "queue": [0] * max(1, len(screws) // 3)}
        b = R.Board(st)
        cands.sort(key=lambda s: (-counts[s["plate"]], 0 if b.visible(screws.index(s)) else 1, -s["y"]))
        screws.remove(cands[0])
    return screws


def make_queue(boxes, colors, rnd):
    """상자 색 순서 — 색이 골고루, 되도록 같은 색이 붙지 않게."""
    base, extra = divmod(boxes, len(colors))
    left = {c: base + (1 if i < extra else 0) for i, c in enumerate(colors)}
    out = []
    prev = None
    while sum(left.values()) > 0:
        picks = [c for c in colors if left[c] > 0 and c != prev]
        if not picks:
            picks = [c for c in colors if left[c] > 0]
        picks.sort(key=lambda c: -left[c])
        top = [c for c in picks if left[c] == left[picks[0]]]
        c = rnd.choice(top)
        out.append(c)
        left[c] -= 1
        prev = c
    return out


def canonical_order(plates, screws):
    """'위층 판부터 차례로' 푸는 차례 — 색을 붙일 기준선."""
    def key(i):
        s = screws[i]
        return (-plates[s["plate"]]["layer"], s["plate"], s["y"], s["x"])
    return sorted(range(len(screws)), key=key)


def assign_colors(screws, plates, queue, swaps, seed):
    rnd = random.Random(seed)
    order = canonical_order(plates, screws)
    for pos, i in enumerate(order):
        screws[i]["color"] = queue[min(pos // R.BOX_SLOTS, len(queue) - 1)]
    for _ in range(swaps):
        for _try in range(40):
            a, b = rnd.randrange(len(screws)), rnd.randrange(len(screws))
            if screws[a]["color"] != screws[b]["color"]:
                screws[a]["color"], screws[b]["color"] = screws[b]["color"], screws[a]["color"]
                break
    return [s["color"] for s in screws]


def max_temp(stage, sol):
    b = R.Board(stage)
    for i in sol:
        b.tap(i)
    return b.max_temp


def make_stage(spec, seeds=(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)):
    log = []
    for seed in seeds:
        plates = plan_plates(spec, seed)
        if plates is None:
            log.append("seed %d: 판을 놓지 못함" % seed)
            continue
        screws = build_screws(plates)
        boxes = len(screws) // R.BOX_SLOTS
        if len(screws) < 9 or len(screws) > 36:
            log.append("seed %d: 나사 %d개 (9~36 밖)" % (seed, len(screws)))
            continue
        # 판이 화면을 충분히 채우는지
        x0 = min(R.plate_bbox(p)[0] for p in plates)
        y0 = min(R.plate_bbox(p)[1] for p in plates)
        x1 = max(R.plate_bbox(p)[2] for p in plates)
        y1 = max(R.plate_bbox(p)[3] for p in plates)
        if max(x1 - x0, y1 - y0) < 260 or min(x1 - x0, y1 - y0) < 130:
            log.append("seed %d: 판이 너무 작게 모임 (%.0f×%.0f)" % (seed, x1 - x0, y1 - y0))
            continue
        for swap in range(spec["swaps"], -1, -1):
            for s2 in (seed, seed + 100, seed + 200):
                rnd = random.Random(s2 * 7919 + spec["n"] * 13 + swap)
                queue = make_queue(boxes, spec["colors"], rnd)
                cols = assign_colors(screws, plates, queue, swap, s2 * 104729 + spec["n"])
                stage = {
                    "n": spec["n"], "title": spec["title"], "level": spec["level"],
                    "tip": spec["tip"],
                    "plates": [{k: v for k, v in p.items()} for p in plates],
                    "screws": [dict(s, color=c) for s, c in zip(screws, cols)],
                    "queue": queue,
                }
                cnt, need = {}, {}
                for s in stage["screws"]:
                    cnt[s["color"]] = cnt.get(s["color"], 0) + 1
                for c in queue:
                    need[c] = need.get(c, 0) + 1
                if any(k != need.get(c, 0) * R.BOX_SLOTS for c, k in cnt.items()):
                    continue
                probs = R.structural_check(stage)
                if probs:
                    log.append("swap %d seed %d 구조: %s" % (swap, s2, probs[0]))
                    continue
                sol, nodes = R.solve(stage)
                if sol is None:
                    log.append("swap %d seed %d: 못 품 (%d nodes)" % (swap, s2, nodes))
                    continue
                ok, why = R.replay(stage, sol)
                if not ok:
                    log.append("swap %d seed %d: 되짚기 실패 %s" % (swap, s2, why))
                    continue
                mt = max_temp(stage, sol)
                if mt > MAX_TEMP_OK:
                    log.append("swap %d seed %d: 임시 구멍 %d칸 (너무 빡빡)" % (swap, s2, mt))
                    continue
                b = R.Board(stage)
                stage["solution"] = sol
                stage["_meta"] = {
                    "screws": len(screws), "boxes": boxes,
                    "layers": max(p["layer"] for p in plates) + 1, "plateCount": len(plates),
                    "swaps": swap, "seed": s2, "nodes": nodes, "maxTemp": mt,
                    "visible0": sum(1 for i in range(len(screws)) if b.visible(i)),
                    "covered": sum(1 for i in range(len(screws)) if not b.visible(i)),
                    "w": round(x1 - x0), "h": round(y1 - y0),
                }
                return stage, log
    raise SystemExit("스테이지 %d 를 못 빚었습니다:\n  %s" % (spec["n"], "\n  ".join(log[-8:])))


# ---------------------------------------------------------------- 쓰기
def js_data(stages):
    out = []
    for st in stages:
        out.append({
            "n": st["n"], "title": st["title"], "level": st["level"], "tip": st["tip"],
            "plates": st["plates"],
            "screws": [[round(s["x"], 2), round(s["y"], 2), s["color"], s["plate"]] for s in st["screws"]],
            "queue": st["queue"],
            "solution": st["solution"],
        })
    return out


def write_js(path, stages):
    colors = [c for c, _n in PALETTE]
    names = [n for _c, n in PALETTE]
    body = json.dumps(js_data(stages), ensure_ascii=False, separators=(",", ":"))
    txt = (
        "/* =====================================================================\n"
        "   SCREW JAM — 나사 풀기 퍼즐 · 미리 빚은 스테이지 (자동 생성 파일)\n"
        "   ---------------------------------------------------------------------\n"
        "   tools/bake-stages.py 가 만듭니다. 손으로 고치지 마세요.\n"
        "   모두 sj_rules.solve() 로 '클리어 가능'을 확인한 판이고, solution 은\n"
        "   그 확인에 쓴 누르는 차례(나사 번호)입니다.\n"
        "   screws: [x(칸), y(칸), color, plate]  ·  queue: 상자 색 순서\n"
        "   ===================================================================== */\n"
        "window.SJ_DATA = {\n"
        "  v: '20261215b',\n"
        "  cell: %d,\n"
        "  origin: %d,\n"
        "  board: %d,\n"
        "  colors: %s,\n"
        "  colorNames: %s,\n"
        "  stages: %s\n"
        "};\n"
    ) % (R.CELL, R.ORIGIN, R.BOARD, json.dumps(colors), json.dumps(names, ensure_ascii=False), body)
    with open(path, "w", encoding="utf-8") as f:
        f.write(txt)


def main():
    report_only = "--report" in sys.argv
    stages = []
    for spec in STAGE_SPECS:
        st, log = make_stage(spec)
        stages.append(st)
        m = st["_meta"]
        print("S%-2d %-8s 나사 %2d · 상자 %2d · 판 %d · 층 %d · 처음보임 %2d (가림 %2d) · 판크기 %d×%d · 최대임시 %d · 맞바꿈 %2d"
              % (st["n"], st["title"], m["screws"], m["boxes"], m["plateCount"], m["layers"],
                 m["visible0"], m["covered"], m["w"], m["h"], m["maxTemp"], m["swaps"]))
    ok_count = 0
    for st in stages:
        ok, why = R.replay(st, st["solution"])
        print("  검증 S%-2d %s — %s" % (st["n"], "OK" if ok else "실패", why))
        ok_count += 1 if ok else 0
    print("총 %d/%d 판 클리어 검증" % (ok_count, len(stages)))
    if report_only:
        return
    if ok_count != len(stages):
        raise SystemExit("검증에 실패한 판이 있어 쓰지 않습니다.")
    out = os.path.join(ROOT, "js", "stages.js")
    write_js(out, stages)
    print("wrote", out)


if __name__ == "__main__":
    main()
