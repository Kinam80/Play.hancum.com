#!/usr/bin/env python3
"""🍢 골목 분식집 타이쿤 — 자동 밸런스 시뮬레이션
게임 규칙(조리 시간·가격·인내심·팁·콤보·이벤트·업그레이드)을 그대로 옮겨,
가상 플레이어(반응 속도·탭 속도·황금 반응 지연)로 1~5일차 + 무한 모드(6~15일차)를
수백 번 돌려 ★1/★2/★3 달성률과 평균 매출을 확인한다.

사용:  python3 games/bunsik-tycoon/tools/balance_sim.py
"""
import random, statistics, sys, json

R = random.Random(20261227)

MENUS = {
    "tteok":  dict(name="떡볶이",  cook=3.2, price=4000, unlock=1),
    "odeng":  dict(name="어묵탕",  cook=2.0, price=3000, unlock=1),
    "kimbap": dict(name="김밥",    cook=2.8, price=4500, unlock=2),
    "fry":    dict(name="모듬튀김", cook=4.0, price=5000, unlock=3),
}
MENU_IDS = list(MENUS.keys())

DAYS = {
    1: dict(time=60, slots=2, mix=[(1, 1.00)], targets=(32000, 44000, 56000), event="normal", arrival=5.5),
    2: dict(time=60, slots=3, mix=[(1, 0.60), (2, 0.40)], targets=(55000, 72000, 90000), event="normal", arrival=5.0),
    3: dict(time=65, slots=3, mix=[(1, 0.40), (2, 0.60)], targets=(82000, 106000, 132000), event="rain", arrival=4.8),
    4: dict(time=70, slots=3, mix=[(2, 0.65), (3, 0.35)], targets=(115000, 145000, 178000), event="tv", arrival=4.8),
    5: dict(time=75, slots=3, mix=[(2, 0.40), (3, 0.60)], targets=(150000, 188000, 230000), event="fever", arrival=5.2),
}

EVENTS = {
    "normal": dict(weight={}, price={}, golden=1.0, tip=1.0, patience=1.0, cook=1.0, arrival=1.0,
                   set_prob_add=0.0, combo=1.0),
    "rain":   dict(weight={"tteok": 2.5, "odeng": 2.5}, price={"tteok": 1.3, "odeng": 1.3},
                   golden=1.0, tip=1.0, patience=1.0, cook=1.0, arrival=1.0, set_prob_add=0.0, combo=1.0),
    "school": dict(weight={"student": 3.0, "kid": 2.0}, price={}, golden=1.0, tip=1.0, patience=1.0,
                   cook=1.0, arrival=1.0, set_prob_add=0.25, combo=1.5),
    "tv":     dict(weight={}, price={}, golden=2.5, tip=1.5, patience=1.0, cook=1.0, arrival=1.0,
                   set_prob_add=0.0, combo=1.0),
    "picnic": dict(weight={"kimbap": 3.0}, price={}, golden=1.0, tip=1.0, patience=1.2, cook=1.0,
                   arrival=1.0, set_prob_add=0.0, combo=1.0),
    "fever":  dict(weight={}, price={}, golden=1.0, tip=1.0, patience=1.0, cook=0.8, arrival=0.65,
                   set_prob_add=0.0, combo=1.0),
}
INF_EVENTS = ["rain", "school", "tv", "picnic", "fever"]

CUSTOMERS = {
    "student": dict(name="동네 학생", weight=34, patience=12.5, tip=1.0),
    "worker":  dict(name="바쁜 직장인", weight=22, patience=9.0, tip=1.35),
    "grandma": dict(name="단골 할머니", weight=18, patience=17.0, tip=1.0),
    "kid":     dict(name="꼬마 손님", weight=20, patience=14.0, tip=1.0),
    "golden":  dict(name="황금 단골 아저씨", weight=6, patience=12.0, tip=2.0),
}

UPGRADE_COSTS = {
    "speed":   [18000, 38000, 68000, 140000, 260000],
    "plates":  [22000, 46000, 80000, 155000, 290000],
    "price":   [20000, 42000, 75000, 145000, 270000],
    "service": [16000, 34000, 60000, 120000, 220000],
}

GOLD_WINDOW = 3.0
GOLD_TIP_RATE = 0.125      # 기본 팁 25%의 1.5배(37.5%)가 되도록 더해 주는 차액
BASE_TIP_RATE = 0.25
COMBO_WINDOW = 6.0
COMBO_BONUS = 500
PARTIAL_HEAL = 0.25
ARRIVAL_BASE_INF = 3.8


def r10(x):
    return int(round(x / 10.0) * 10)


def targets_for_day(day):
    if day <= 5:
        return DAYS[day]["targets"]
    base = 150000.0
    for _ in range(6, day + 1):
        base = round(base * 1.12 / 1000.0) * 1000
    return (int(base), int(round(base * 1.25 / 1000.0) * 1000), int(round(base * 1.53 / 1000.0) * 1000))


def day_config(day):
    if day <= 5:
        c = dict(DAYS[day])
        c["menus"] = [m for m in MENU_IDS if MENUS[m]["unlock"] <= day]
        return c
    menus = list(MENU_IDS)
    return dict(time=75, slots=3, mix=[(2, 0.30), (3, 0.70)], targets=targets_for_day(day),
                event=R.choice(INF_EVENTS), arrival=max(2.2, ARRIVAL_BASE_INF - 0.06 * (day - 6)),
                menus=menus)


def stars(revenue, targets):
    if revenue >= targets[2]:
        return 3
    if revenue >= targets[1]:
        return 2
    if revenue >= targets[0]:
        return 1
    return 0


def simulate(day, lv=None, profile=None, rng=None, event_override=None):
    rng = rng or R
    lv = lv or dict(speed=0, plates=0, price=0, service=0)
    profile = profile or dict(name="보통", R=0.40, notice=0.35, coin_linger=0.3, hesitate=0.0)
    cfg = day_config(day)
    ev_id = event_override or cfg["event"]
    ev = EVENTS[ev_id]
    cook_mult = (1.0 - 0.15 * lv["speed"]) * ev["cook"]
    capacity = 1 + lv["plates"]
    price_add = 1000 * lv["price"]
    tip_threshold = max(0.25, 0.50 - 0.05 * lv["service"])
    arrival = cfg["arrival"] * ev["arrival"]
    menus = cfg["menus"]

    def menu_price(m):
        base = MENUS[m]["price"] + price_add
        return r10(base * ev["price"].get(m, 1.0))

    # 고객 유형 가중치
    type_w = {}
    total_w = 0.0
    for cid, cd in CUSTOMERS.items():
        if cid == "golden" and day < 4:
            continue
        w = cd["weight"] * ev["weight"].get(cid, 1.0)
        if cid == "golden":
            w *= ev["golden"]
        type_w[cid] = w
        total_w += w

    def pick_type():
        r = rng.random() * total_w
        acc = 0.0
        for cid, w in type_w.items():
            acc += w
            if r <= acc:
                return cid
        return "student"

    # 주문 크기 분포
    def pick_size(ctype):
        sizes = cfg["mix"]
        r = rng.random()
        acc = 0.0
        size = sizes[-1][0]
        for s, p in sizes:
            acc += p
            if r <= acc:
                size = s
                break
        max_size = max(s for s, _ in sizes)
        if max_size > 1:
            if ctype == "grandma" and rng.random() < 0.35:
                size = min(3, size + 1)
            if ev["set_prob_add"] > 0 and rng.random() < ev["set_prob_add"]:
                size = min(3, size + 1)
        if ctype == "kid":
            size = 1
        return size

    def pick_menu(ctype):
        pool = ["tteok", "odeng"] if ctype == "kid" else menus
        ws = [ev["weight"].get(m, 1.0) for m in pool]
        r = rng.random() * sum(ws)
        acc = 0.0
        for m, w in zip(pool, ws):
            acc += w
            if r <= acc:
                return m
        return pool[-1]

    def make_order(ctype):
        size = pick_size(ctype)
        order = [pick_menu(ctype) for _ in range(size)]
        if size > 1 and len(set(order)) == 1 and len(menus) > 1:
            for _ in range(3):
                alt = pick_menu(ctype)
                if alt != order[0]:
                    order[-1] = alt
                    break
        return order

    # 상태
    slots = [None] * cfg["slots"]
    stations = {m: dict(cook_until=None, ready=[], cook_total=MENUS[m]["cook"] * cook_mult)
                for m in menus}
    t = 0.0
    dt = 0.02
    time_total = cfg["time"]
    arrive_cd = 0.35
    next_decide = 0.0
    revenue = 0.0
    combo = 1
    last_complete = -999.0
    served = 0
    left = 0
    golden_serves = 0
    partial_serves = 0
    max_combo = 1
    tips_total = 0
    log_orders = 0
    R_act = profile["R"]
    notice = profile["notice"]
    coin_linger = profile["coin_linger"]
    hesitate = profile.get("hesitate", 0.0)

    def spawn(idx):
        ctype = pick_type()
        cd = CUSTOMERS[ctype]
        pmax = (cd["patience"] + 2.5 * lv["service"]) * ev["patience"]
        order = make_order(ctype)
        slots[idx] = dict(type=ctype, order=order, left=list(order), patience=pmax, pmax=pmax,
                          state="waiting", gold_acc=0.0, spawn=t, done_at=None, leave_at=None)

    while t < time_total:
        # 조리 완료
        for m, st in stations.items():
            if st["cook_until"] is not None and t >= st["cook_until"]:
                st["ready"].append(st["cook_until"])
                st["cook_until"] = None
        # 인내심 감소
        for i, c in enumerate(slots):
            if c is None:
                continue
            if c["state"] == "waiting":
                c["patience"] -= dt
                if c["patience"] <= 0:
                    c["patience"] = 0
                    c["state"] = "leaving"
                    c["leave_at"] = t + 0.75
                    left += 1
                    combo = 1
            elif c["state"] == "leaving" and t >= c["leave_at"]:
                slots[i] = None
            elif c["state"] == "done" and t >= c["done_at"]:
                # 동전 방치: 다음 손님은 수거 후 입장 (여기서는 상태만 유지)
                pass
        # 손님 입장
        arrive_cd -= dt
        if arrive_cd <= 0:
            for i in range(cfg["slots"]):
                if slots[i] is None:
                    spawn(i)
                    arrive_cd = arrival * rng.uniform(0.88, 1.12)
                    break
        # 콤보 타이머
        if combo > 1 and t - last_complete > COMBO_WINDOW:
            combo = 1

        # 플레이어 행동
        if t >= next_decide:
            acted = False
            if hesitate > 0 and rng.random() < hesitate:
                next_decide = t + R_act * 0.6
                t += dt
                continue
            # 1) 동전 수거
            best_coin = None
            for i, c in enumerate(slots):
                if c is not None and c["state"] == "done" and t - c["done_at"] >= coin_linger:
                    if best_coin is None or c["done_at"] < slots[best_coin]["done_at"]:
                        best_coin = i
            if best_coin is not None:
                c = slots[best_coin]
                revenue += c["coin"]
                slots[best_coin] = None
                served += 1
                acted = True
            if not acted:
                # 2) 완성 음식 서빙 (가장 인내심 낮은 손님)
                best_pair = None
                for m in menus:
                    st = stations[m]
                    if st["ready"] and t - st["ready"][0] >= notice:
                        for i, c in enumerate(slots):
                            if c is not None and c["state"] == "waiting" and m in c["left"]:
                                ratio = c["patience"] / c["pmax"]
                                if best_pair is None or ratio < best_pair[0]:
                                    best_pair = (ratio, m, i)
                if best_pair:
                    _, m, i = best_pair
                    c = slots[i]
                    st = stations[m]
                    ready_at = st["ready"].pop(0)
                    c["left"].remove(m)
                    price = menu_price(m)
                    if t - ready_at <= GOLD_WINDOW:
                        gt = r10(price * GOLD_TIP_RATE)
                        c["gold_acc"] += gt
                        golden_serves += 1
                    if c["left"]:
                        c["patience"] = min(c["pmax"], c["patience"] + PARTIAL_HEAL * c["pmax"])
                        partial_serves += 1
                    else:
                        total = sum(menu_price(x) for x in c["order"])
                        ratio = c["patience"] / c["pmax"]
                        tip = 0.0
                        if ratio >= tip_threshold:
                            tip = r10(total * BASE_TIP_RATE * CUSTOMERS[c["type"]]["tip"] * ev["tip"])
                        if t - last_complete <= COMBO_WINDOW:
                            combo = min(5, combo + 1)
                        else:
                            combo = 1
                        max_combo = max(max_combo, combo)
                        bonus = r10(COMBO_BONUS * ev["combo"] * (2 if combo == 5 else 1)) if combo >= 2 else 0
                        c["coin"] = total + tip + bonus + int(c["gold_acc"])
                        tips_total += tip + c["gold_acc"]
                        c["state"] = "done"
                        c["done_at"] = t
                        last_complete = t
                        log_orders += 1
                    acted = True
            if not acted:
                # 3) 조리 시작 (수요 > 준비+조리중)
                demand = {}
                for c in slots:
                    if c is not None and c["state"] == "waiting":
                        for m in c["left"]:
                            demand[m] = demand.get(m, 0) + 1
                best_start = None
                for m in menus:
                    st = stations[m]
                    if st["cook_until"] is None and len(st["ready"]) < capacity:
                        pipeline = len(st["ready"]) + (1 if st["cook_until"] is not None else 0)
                        need = demand.get(m, 0) - pipeline
                        if need > 0:
                            if best_start is None or need > best_start[0] or (
                                    need == best_start[0] and st["cook_total"] > stations[best_start[1]]["cook_total"]):
                                best_start = (need, m)
                if best_start:
                    m = best_start[1]
                    stations[m]["cook_until"] = t + stations[m]["cook_total"]
                    acted = True
            next_decide = t + (R_act if acted else min(0.03, R_act))
        t += dt

    # 마감: 남은 동전 자동 수거
    for c in slots:
        if c is not None and c["state"] == "done":
            revenue += c["coin"]
            served += 1
    return dict(day=day, event=ev_id, revenue=int(revenue), stars=stars(revenue, cfg["targets"]),
                orders=served, left=left, golden=golden_serves, partial=partial_serves,
                max_combo=max_combo, targets=cfg["targets"], tips=int(tips_total))


PROFILES = [
    dict(name="초보", R=0.75, notice=1.00, coin_linger=1.00, hesitate=0.25),
    dict(name="보통", R=0.48, notice=0.50, coin_linger=0.40, hesitate=0.10),
    dict(name="능숙", R=0.26, notice=0.10, coin_linger=0.10, hesitate=0.03),
    dict(name="고수", R=0.15, notice=0.00, coin_linger=0.00, hesitate=0.00),
]


def run_day(day, lv, n=120):
    out = {}
    for prof in PROFILES:
        rs = [simulate(day, lv, prof) for _ in range(n)]
        rev = [r["revenue"] for r in rs]
        st = [r["stars"] for r in rs]
        out[prof["name"]] = dict(
            avg=int(statistics.mean(rev)), min=min(rev), max=max(rev),
            s1=round(100 * sum(1 for s in st if s >= 1) / n),
            s2=round(100 * sum(1 for s in st if s >= 2) / n),
            s3=round(100 * sum(1 for s in st if s >= 3) / n),
            left=round(statistics.mean([r["left"] for r in rs]), 1),
            orders=round(statistics.mean([r["orders"] for r in rs]), 1),
            golden=round(statistics.mean([r["golden"] for r in rs]), 1),
            partial=round(statistics.mean([r["partial"] for r in rs]), 1),
            combo=round(statistics.mean([r["max_combo"] for r in rs]), 1),
        )
    return out


def main():
    n = 120
    zero = dict(speed=0, plates=0, price=0, service=0)
    print("=" * 104)
    print("🍢 골목 분식집 타이쿤 — 밸런스 시뮬레이션 (프로필별 %d판 평균)" % n)
    print("프로필: 초보(탭 0.75s·반응 1.0s·망설임 25%) / 보통(0.48s·0.5s·10%) / 능숙(0.26s·0.1s·3%) / 고수(0.15s·0s·0%)")
    print("=" * 104)
    for day in range(1, 6):
        cfg = DAYS[day]
        res = run_day(day, zero, n)
        print("\n■ %d일차 (무업그레이드, 이벤트=%s, %d초, %d슬롯) 목표 ★1 %s / ★2 %s / ★3 %s"
              % (day, cfg["event"], cfg["time"], cfg["slots"], *[format(x, ",") for x in cfg["targets"]]))
        for pname, r in res.items():
            print("   %-3s 평균 %7s원 [%7s~%7s] ★1 %3d%% ★2 %3d%% ★3 %3d%% | 주문 %4.1f · 나감 %3.1f · 황금 %4.1f · 부분 %3.1f · 콤보 %3.1f"
                  % (pname, format(r["avg"], ","), format(r["min"], ","), format(r["max"], ","),
                     r["s1"], r["s2"], r["s3"], r["orders"], r["left"], r["golden"], r["partial"], r["combo"]))

    # 자동 구매 성장 경로: 매일 번 돈으로 가장 싼 다음 업그레이드부터 구매하며 1→18일차 진행
    print("\n" + "=" * 104)
    print("■ 성장 경로 (보통 플레이어 · 매일 상점에서 가장 싼 업그레이드부터 자동 구매 · 1→18일차)")
    print("=" * 104)
    for pname in ("보통", "능숙"):
        prof = [q for q in PROFILES if q["name"] == pname][0]
        rng = random.Random(11)
        coins = 0; lv = dict(speed=0, plates=0, price=0, service=0); day = 1; fails = 0
        print("  [%s]" % pname)
        while day <= 18 and fails < 6:
            r = simulate(day, lv, prof, rng=rng)
            coins += r["revenue"]
            changed = True
            while changed:
                changed = False
                opts = [(UPGRADE_COSTS[k][lv[k]], k) for k in ("service", "price", "speed", "plates") if lv[k] < 5]
                if not opts:
                    break
                cost, k = min(opts)
                if coins >= cost:
                    coins -= cost; lv[k] += 1; changed = True
            tg = targets_for_day(day)
            print("    %2d일차 %-6s %8s원 ★%d | 목표 %s/%s/%s | Lv 속%d 접%d 가%d 친%d"
                  % (day, r["event"], format(r["revenue"], ","), r["stars"], format(tg[0], ","), format(tg[1], ","), format(tg[2], ","),
                     lv["speed"], lv["plates"], lv["price"], lv["service"]))
            if r["stars"] >= 1:
                day += 1
            else:
                fails += 1

    # 업그레이드 성장 경로: 5일차까지 자연스럽게 사는 업그레이드
    print("\n" + "=" * 104)
    print("■ 성장 경로 시나리오 (보통/능숙 플레이어가 매일 상점에서 업그레이드 구매)")
    print("=" * 104)
    budget_plans = {
        2: dict(speed=0, plates=0, price=0, service=1),
        3: dict(speed=1, plates=0, price=0, service=1),
        4: dict(speed=1, plates=1, price=0, service=1),
        5: dict(speed=2, plates=1, price=1, service=1),
    }
    for day in range(1, 6):
        lv = budget_plans.get(day, zero)
        res = run_day(day, lv, n)
        print("\n  %d일차 업글 %s" % (day, lv))
        for pname in ("보통", "능숙", "고수"):
            r = res[pname]
            print("     %-3s 평균 %7s원 ★1 %3d%% ★2 %3d%% ★3 %3d%% (주문 %4.1f)" %
                  (pname, format(r["avg"], ","), r["s1"], r["s2"], r["s3"], r["orders"]))

    print("\n" + "=" * 104)
    print("■ 무한 경영 모드 (6~14일차, 업그레이드 누적 예시)")
    print("=" * 104)
    lvs = {
        6: dict(speed=2, plates=1, price=1, service=1),
        7: dict(speed=2, plates=2, price=2, service=1),
        8: dict(speed=3, plates=2, price=2, service=2),
        9: dict(speed=3, plates=3, price=2, service=2),
        10: dict(speed=3, plates=3, price=3, service=3),
        12: dict(speed=4, plates=4, price=4, service=4),
        14: dict(speed=5, plates=5, price=5, service=5),
    }
    for day, lv in lvs.items():
        tg = targets_for_day(day)
        rs = [simulate(day, lv, PROFILES[2]) for _ in range(n)]
        rev = [r["revenue"] for r in rs]
        st = [r["stars"] for r in rs]
        evs = {}
        for r in rs:
            evs[r["event"]] = evs.get(r["event"], 0) + 1
        print("  %2d일차 Lv%s 목표 %s/%s/%s | 능숙 평균 %8s원 ★1 %3d%% ★2 %3d%% ★3 %3d%% | 이벤트 %s"
              % (day, "".join(str(lv[k]) for k in ("speed", "plates", "price", "service")),
                 format(tg[0], ","), format(tg[1], ","), format(tg[2], ","),
                 format(int(statistics.mean(rev)), ","),
                 round(100 * sum(1 for s in st if s >= 1) / n),
                 round(100 * sum(1 for s in st if s >= 2) / n),
                 round(100 * sum(1 for s in st if s >= 3) / n),
                 evs))

    # 이벤트 효과 단독 비교 (3일차·4일차·5일차·무한 6일차 느낌)
    print("\n" + "=" * 104)
    print("■ 이벤트 5종 효과 비교 (무한형 설정 75초·3슬롯·2개 35%/3개 65% · 업글 속2/접1/가1/친1 · 고수)")
    print("=" * 104)
    for ev_id in ["normal"] + INF_EVENTS:
        rs = []
        for _ in range(n):
            r = simulate(6, dict(speed=2, plates=1, price=1, service=1), PROFILES[3], event_override=ev_id)
            rs.append(r)
        rev = [r["revenue"] for r in rs]
        print("  %-7s 평균 %8s원 [%7s~%7s] 주문 %4.1f · 황금서빙 %4.1f · 최고콤보 %3.1f · 나감 %3.1f"
              % (ev_id, format(int(statistics.mean(rev)), ","), format(min(rev), ","), format(max(rev), ","),
                 statistics.mean([r["orders"] for r in rs]), statistics.mean([r["golden"] for r in rs]),
                 statistics.mean([r["max_combo"] for r in rs]), statistics.mean([r["left"] for r in rs])))


if __name__ == "__main__":
    main()
