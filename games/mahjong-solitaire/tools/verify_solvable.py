#!/usr/bin/env python3
"""1인 마작 짝맞추기 — 난이도별 '100% 풀리는 배치' 독립 검증
사용:
  python3 games/mahjong-solitaire/tools/verify_solvable.py            # 로컬 서버
  python3 games/mahjong-solitaire/tools/verify_solvable.py live       # 라이브
  python3 games/mahjong-solitaire/tools/verify_solvable.py local 50   # 시드 수 지정

하는 일:
  · 브라우저의 역방향 생성기(window.__MJ.debugGenerate)로 모드마다 시드 1..N 배치를 받아 온다.
  · 파이썬이 '따로 구현한' 자유 패 판정·맞춤 판정으로 풀이 순서(witness)를 처음부터 끝까지
    재생해, 0패까지 실제로 풀리는 해(solution)가 존재함을 증명한다.
  · 패 수·층별 패 수·좌표 중복·그림 짝의 짝수성도 함께 확인한다.
"""
import os, sys, json, time, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(GAME))
PORT = 8983
ENV = {"LD_LIBRARY_PATH": "/workspace/.libs/root/usr/lib/x86_64-linux-gnu"}
OUT = os.environ.get("MAHJONG_SHOTS", "/workspace/work/mahjong_solitaire_shots")

LAYER_COUNTS = {
    "easy": [24, 12],
    "normal": [28, 18, 10],
    "hard": [40, 28, 18, 10],
}
TILE_TOTALS = {"easy": 36, "normal": 56, "hard": 96}
SEEDS = 50


def is_free(tile, tiles):
    """표준 마작 솔리테어 자유 패 판정 (파이썬 독립 구현)."""
    for o in tiles:
        if o is tile:
            continue
        # ① 위에 겹쳐 덮은 패
        if o["z"] > tile["z"] and abs(o["x"] - tile["x"]) < 2 and abs(o["y"] - tile["y"]) < 2:
            return False
    left = right = False
    for o in tiles:
        if o is tile or o["z"] != tile["z"]:
            continue
        if abs(o["y"] - tile["y"]) < 2:
            if o["x"] == tile["x"] - 2:
                left = True
            elif o["x"] == tile["x"] + 2:
                right = True
    return not (left and right)


def kinds_match(a, b, group_of):
    if a == b:
        return True
    ga, gb = group_of(a), group_of(b)
    if ga == "flower" and gb == "flower":
        return True
    if ga == "season" and gb == "season":
        return True
    return False


def free_pair_count(tiles, group_of):
    cnt = {}
    for t in tiles:
        g = group_of(t["kind"])
        key = "__flower" if g == "flower" else ("__season" if g == "season" else t["kind"])
        cnt[key] = cnt.get(key, 0) + 1
    return sum(v // 2 for v in cnt.values())


def verify_board(board, group_of, partial=False):
    """배치 하나를 독립 검증. (ok, reasons) 반환.
    partial=True 이면 이미 진행 중인 판(섞기 직후 등)처럼 남은 패만 검사한다."""
    reasons = []
    mode = board["mode"]
    tiles = board["tiles"]
    witness = board["witness"]
    expect_total = TILE_TOTALS.get(mode)

    if not partial and expect_total is not None and len(tiles) != expect_total:
        reasons.append("패 수 %d != %d" % (len(tiles), expect_total))
    seen = set()
    for t in tiles:
        if (t["x"], t["y"], t["z"]) in seen:
            reasons.append("좌표 중복 %s" % ((t["x"], t["y"], t["z"]),))
        seen.add((t["x"], t["y"], t["z"]))
    if not partial:
        layer_counts = {}
        for t in tiles:
            layer_counts[t["z"]] = layer_counts.get(t["z"], 0) + 1
        got_layers = [layer_counts.get(z, 0) for z in range(max(layer_counts.keys()) + 1)]
        if mode in LAYER_COUNTS and got_layers != LAYER_COUNTS[mode]:
            reasons.append("층별 패 수 %s != %s" % (got_layers, LAYER_COUNTS[mode]))

    # 그림(종류) 짝의 짝수성: 일반 패는 종류별 짝수, 꽃·계절은 묶음 합이 짝수
    by_kind = {}
    for t in tiles:
        by_kind[t["kind"]] = by_kind.get(t["kind"], 0) + 1
    for k, n in by_kind.items():
        if group_of(k) in ("flower", "season"):
            continue
        if n % 2 != 0:
            reasons.append("그림 %s 가 홀수(%d장)" % (k, n))
    for grp in ("flower", "season"):
        total = sum(n for k, n in by_kind.items() if group_of(k) == grp)
        if total % 2 != 0:
            reasons.append("%s 묶음이 홀수(%d장)" % (grp, total))

    if len(witness) * 2 != len(tiles):
        reasons.append("풀이 순서 길이 %d != 패/2 %d" % (len(witness), len(tiles) // 2))

    remaining = list(tiles)
    if not remaining:
        return False, ["빈 배치"]
    if free_pair_count(remaining, group_of) < 1:
        reasons.append("시작 시 맞출 수 있는 짝이 없음")
    for step, pair in enumerate(witness):
        a, b = pair
        ta = next((t for t in remaining if t["id"] == a), None)
        tb = next((t for t in remaining if t["id"] == b), None)
        if ta is None or tb is None:
            reasons.append("step %d: 이미 없는 패(%s,%s)" % (step, a, b))
            break
        if ta is tb:
            reasons.append("step %d: 같은 패를 두 번" % step)
            break
        # 두 패는 '같은 순간에' 자유여야 한다 (첫 패를 골라도 판에서 빠지지 않으므로)
        if not is_free(ta, remaining) or not is_free(tb, remaining):
            reasons.append("step %d: 자유 패 아님 (a_free=%s, b_free=%s)" % (step, is_free(ta, remaining), is_free(tb, remaining)))
            break
        if not kinds_match(ta["kind"], tb["kind"], group_of):
            reasons.append("step %d: 그림 불일치 %s vs %s" % (step, ta["kind"], tb["kind"]))
            break
        remaining.remove(ta)
        remaining.remove(tb)
    if remaining:
        reasons.append("풀이 후 %d패 남음" % len(remaining))
    return (len(reasons) == 0), reasons


def main():
    args = [a for a in sys.argv[1:] if a not in ("local", "live")]
    LIVE = "live" in sys.argv[1:]
    seeds = int(args[0]) if args else SEEDS
    os.makedirs(OUT, exist_ok=True)
    if LIVE:
        url = "https://play.hancum.com/games/mahjong-solitaire/?notrack=1"
    else:
        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *a, **kw):
                super().__init__(*a, directory=REPO, **kw)
            def log_message(self, *a):
                pass
        socketserver.TCPServer.allow_reuse_address = True
        httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
        httpd.daemon_threads = True
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        url = "http://127.0.0.1:%d/games/mahjong-solitaire/?qa=1" % PORT

    report = {"url": url, "seeds": seeds, "modes": {}, "started": time.strftime("%Y-%m-%d %H:%M:%S")}
    total = passed = 0
    with sync_playwright() as p:
        b = p.chromium.launch(env={**os.environ, **ENV}, args=["--single-process", "--no-zygote", "--disable-gpu", "--disable-dev-shm-usage"])
        pg = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR").new_page()
        pg.goto(url, wait_until="load", timeout=45000)
        pg.wait_for_timeout(300)
        gmap = pg.evaluate("() => { const m={}; window.MJTiles.LIST.forEach(k => m[k.id]=k.group); return m; }")
        group_of = lambda k: gmap[k]
        for mode in ("easy", "normal", "hard"):
            ok_n = 0
            bad = []
            t0 = time.time()
            boards = pg.evaluate("""(args) => {
                const out = [];
                for (let s = 1; s <= args.seeds; s++) out.push(window.__MJ.debugGenerate(args.mode, s));
                return out;
            }""", {"mode": mode, "seeds": seeds})
            for board in boards:
                ok, reasons = verify_board(board, group_of)
                total += 1
                if ok:
                    ok_n += 1
                    passed += 1
                else:
                    bad.append({"seed": board.get("seed"), "reasons": reasons[:3]})
            dt = time.time() - t0
            report["modes"][mode] = {"ok": ok_n, "total": seeds, "failed": bad, "seconds": round(dt, 2)}
            print("  [%s] %s: %d / %d 시드 풀이 가능 (%.1fs)" % ("PASS" if ok_n == seeds else "FAIL", mode, ok_n, seeds, dt))
            for x in bad[:3]:
                print("      실패:", x)
        b.close()
    report["total"] = total
    report["passed"] = passed
    report["finished"] = time.strftime("%Y-%m-%d %H:%M:%S")
    rp = os.path.join(OUT, "solvable_report.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print("\n결과: %d / %d 배치 풀이 가능 — 보고서 %s" % (passed, total, rp))
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
