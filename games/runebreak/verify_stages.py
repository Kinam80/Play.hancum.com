#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK 스테이지 검증기 (Stage Solver / Verifier)
=====================================================

`data/stages.json` 의 모든 스테이지(이지·노말·하드 각 100, 총 300)를 실제 게임
규칙으로 시뮬레이션하여 "클리어 가능한 선택 순서가 최소 1개 존재" 함을 증명한다.

시뮬레이션하는 규칙
  * 레이어: 위층(더 높은 l) 유물과 사각형이 겹치면 아래 유물은 선택 불가
  * 7칸 인벤토리, 같은 기본 유물 3개 → 자동 제거
  * 무지개 수정(rainbow): 와일드카드로 어떤 기본 유물과도 매칭
  * 폭발 룬(bomb): 선택하면 3×3 칸(중심 기준 반칸 2 이내)의 유물을 제거
  * 열쇠 룬(key): 선택하면 같은 색상 봉인(seal)을 모두 해제 (슬롯을 차지하지 않음)
  * 순간이동 룬(teleport): 지정된 두 기본 유물의 속성(위치)을 교환 (슬롯 X)
  * 얼음 봉인(ice): 매치가 일어날 때마다 1씩 녹고, 0 이 되면 선택 가능
  * 저주받은 상자(chest): 정해진 횟수의 매치가 일어나야 열림 (장애물, 슬롯 X)
  * 금속 핀(pin): 연결된 유물이 모두 제거되면 함께 풀림 (장애물, 슬롯 X)
  * 인벤토리 7칸이 가득 차 더 이상 선택할 수 없으면 실패(탐색에서 제외)
  * 기본 유물·무지개 수정이 하나도 남지 않으면 클리어

사용법
    python3 verify_stages.py                  # 300개 전체 검증 + 요약
    python3 verify_stages.py --diff hard      # 하드 100개만
    python3 verify_stages.py --stage 7        # 특정 스테이지의 해답 경로까지 출력
    python3 verify_stages.py --data path.json
    python3 verify_stages.py --json           # 기계 판독용 결과
    python3 verify_stages.py --stats          # 세 난이도 난이도 계따 표

종료 코드: 모든 스테이지가 검증되면 0, 하나라도 실패하면 1.
"""

import argparse
import json
import os
import sys
import time

BASE_TYPES = ("flame", "water", "life", "lightning", "magic", "moon",
              "sun", "frost", "ink", "rose", "earth", "bone")
NTYPES = len(BASE_TYPES)
SLOT_CAP = 7
BOMB_RADIUS = 2  # 반칸 단위 (유물 중심끼리 2 = 1칸 → 3×3칸)
OBSTACLE_TYPES = ("chest", "pin")
PICKABLE_SPECIALS = ("bomb", "key", "teleport")
DIFFICULTIES = ("easy", "normal", "hard")


class Puzzle:
    """한 스테이지의 불변 정보(타일 배치/가림 관계/장애물)를 담는다."""

    def __init__(self, stage):
        self.stage = stage
        ts = stage.get("tiles") or []
        if not ts:
            raise ValueError("stage %r has no tiles" % stage.get("id"))
        self.n = len(ts)
        self.c = [int(t["c"]) for t in ts]
        self.r = [int(t["r"]) for t in ts]
        self.l = [int(t.get("l", 0)) for t in ts]
        self.t = [t["t"] for t in ts]
        self.t_tuple = tuple(self.t)
        self.keyc = [t.get("keyColor") for t in ts]
        self.seal = [t.get("seal") for t in ts]
        self.ice0 = [int(t.get("ice", 0) or 0) for t in ts]
        self.cidx = {name: i for i, name in enumerate(BASE_TYPES)}

        self.chest_need = [0] * self.n
        self.pin_need = [0] * self.n
        self.swap = [None] * self.n

        self.has_teleport = False
        self.has_chest = False
        self.obstacles = []
        for i, tp in enumerate(self.t):
            if tp not in BASE_TYPES and tp not in PICKABLE_SPECIALS and tp not in OBSTACLE_TYPES and tp != "rainbow":
                raise ValueError("unknown relic type %r in stage %r" % (tp, stage.get("id")))
            if tp == "key" and not self.keyc[i]:
                raise ValueError("key rune without keyColor at #%d (stage %r)" % (i, stage.get("id")))
            if tp == "chest":
                self.chest_need[i] = int(ts[i].get("needs", 3) or 3)
                self.has_chest = True
            if tp == "pin":
                need = ts[i].get("needs") or []
                if not need:
                    raise ValueError("pin without needs at #%d (stage %r)" % (i, stage.get("id")))
                m = 0
                for j in need:
                    m |= 1 << int(j)
                self.pin_need[i] = m
            if tp == "teleport":
                pair = ts[i].get("swap") or []
                if len(pair) != 2:
                    raise ValueError("teleport without swap pair at #%d (stage %r)" % (i, stage.get("id")))
                a, b = int(pair[0]), int(pair[1])
                if not (0 <= a < self.n and 0 <= b < self.n) or a == b:
                    raise ValueError("teleport swap out of range at #%d" % i)
                for j in (a, b):
                    if self.t[j] not in BASE_TYPES or self.seal[j] or self.ice0[j]:
                        raise ValueError("teleport partner #%d must be a plain base relic" % j)
                self.swap[i] = (a, b)
                self.has_teleport = True
            if tp in OBSTACLE_TYPES:
                self.obstacles.append(i)

        # 기본 유물(무지개 포함) 위치 — 순간이동은 기본↔기본만 바꾸므로 변하지 않는다
        self.base_mask = 0
        for i, tp in enumerate(self.t):
            if tp in self.cidx or tp == "rainbow":
                self.base_mask |= 1 << i

        # above[i] = i 를 덮고 있는(더 높은 레이어에서 겹치는) 타일 비트마스크
        self.above = [0] * self.n
        for i in range(self.n):
            ci, ri = self.c[i], self.r[i]
            for j in range(self.n):
                if self.l[j] <= self.l[i]:
                    continue
                if ci < self.c[j] + 2 and self.c[j] < ci + 2 and ri < self.r[j] + 2 and self.r[j] < ri + 2:
                    self.above[i] |= 1 << j

        # 폭발 룬이 지우는 영역
        self.area = [0] * self.n
        for i in range(self.n):
            if self.t[i] != "bomb":
                continue
            m = 0
            for j in range(self.n):
                if abs(self.c[j] - self.c[i]) <= BOMB_RADIUS and abs(self.r[j] - self.r[i]) <= BOMB_RADIUS:
                    m |= 1 << j
            self.area[i] = m

    # ---------------------------------------------------------------- 상태
    def sweep(self, mask, mcnt):
        """열린 상자/핀은 보드에서 사라진다(아래 유물이 드러난다)."""
        for i in self.obstacles:
            if not (mask >> i) & 1:
                continue
            if self.t[i] == "chest":
                if mcnt >= self.chest_need[i]:
                    mask &= ~(1 << i)
            else:
                if (mask & self.pin_need[i]) == 0:
                    mask &= ~(1 << i)
        return mask

    def available(self, mask, unlocked, ice, mcnt, types=None):
        types = self.t_tuple if types is None else types
        out = []
        m = mask
        while m:
            b = m & -m
            i = b.bit_length() - 1
            m ^= b
            if mask & self.above[i]:
                continue
            tp = types[i]
            if tp in OBSTACLE_TYPES:
                continue
            s = self.seal[i]
            if s is not None:
                ci = self.cidx.get(s)
                if ci is None or not (unlocked >> ci) & 1:
                    continue
            if ice[i] > 0:
                continue
            out.append(i)
        return out

    def open_obstacles(self, mask, mcnt):
        """지금 열려 있는(치울 수 있는 상태가 된) 상자/핀 위치."""
        out = []
        for i in range(self.n):
            tp = self.t[i]
            if tp == "chest" and (mask >> i) & 1 and mcnt >= self.chest_need[i]:
                out.append(i)
            elif tp == "pin" and (mask >> i) & 1 and (mask & self.pin_need[i]) == 0:
                out.append(i)
        return out

    def resolve(self, inv, wild):
        """인벤토리에서 가능한 매칭을 모두 처리. (inv, wild, chain_count)"""
        chains = 0
        while True:
            k = -1
            for t in range(NTYPES):
                if inv[t] >= 3:
                    k = t
                    break
            if k >= 0:
                inv = list(inv)
                inv[k] -= 3
                inv = tuple(inv)
                chains += 1
                continue
            if wild >= 3:
                wild -= 3
                chains += 1
                continue
            if wild >= 1:
                k = -1
                for t in range(NTYPES):
                    if inv[t] == 2:
                        k = t
                        break
                if k >= 0:
                    inv = list(inv)
                    inv[k] = 0
                    inv = tuple(inv)
                    wild -= 1
                    chains += 1
                    continue
            if wild >= 2:
                k = -1
                for t in range(NTYPES):
                    if inv[t] == 1:
                        k = t
                        break
                if k >= 0:
                    inv = list(inv)
                    inv[k] = 0
                    inv = tuple(inv)
                    wild -= 2
                    chains += 1
                    continue
            break
        return inv, wild, chains

    def apply(self, mask, inv, wild, unlocked, ice, mcnt, types, i):
        """타일 i 를 선택했을 때의 새 상태."""
        types = self.t_tuple if types is None else types
        tp = types[i]
        nmask = mask & ~(1 << i)

        if tp == "bomb":
            nmask &= ~self.area[i]
            return self.sweep(nmask, mcnt), inv, wild, unlocked, ice, mcnt, types, 0

        if tp == "key":
            col = self.keyc[i]
            ci = self.cidx.get(col)
            if ci is not None:
                unlocked = unlocked | (1 << ci)
            return self.sweep(nmask, mcnt), inv, wild, unlocked, ice, mcnt, types, 0

        if tp == "teleport":
            a, b = self.swap[i]
            if (mask >> a) & 1 and (mask >> b) & 1:
                nt = list(types)
                nt[a], nt[b] = nt[b], nt[a]
                types = tuple(nt)
            return self.sweep(nmask, mcnt), inv, wild, unlocked, ice, mcnt, types, 0

        if tp == "rainbow":
            wild += 1
        else:
            ci = self.cidx.get(tp)
            if ci is None:
                raise ValueError("unknown relic type %r in stage %r" % (tp, self.stage.get("id")))
            inv = list(inv)
            inv[ci] += 1
            inv = tuple(inv)

        inv, wild, chains = self.resolve(inv, wild)
        if chains:
            ice = tuple((v - 1 if v > 0 else 0) for v in ice)
            mcnt += chains
        return self.sweep(nmask, mcnt), inv, wild, unlocked, ice, mcnt, types, chains

    def won(self, mask):
        return (mask & self.base_mask) == 0

    def greedy_clear(self, limit=1000):
        """'눈앞의 최선'만 고르는 플레이어(탐욕)가 클리어하는지 — 난이도 지표.

        솔버처럼 되돌아가지 않고, 매 수마다 _move_score 가 가장 높은 칸만 고른다.
        이 플레이가 막히면 '한 수 앞을 내다봐야 하는 판'이라는 뜻이다.
        (스테이지 생성기가 이 값을 걸러 난이도 계단을 만든다. 규칙에는 영향 없음.)
        """
        mask = (1 << self.n) - 1
        inv = (0,) * NTYPES
        wild = 0
        unlocked = 0
        ice = tuple(self.ice0)
        mcnt = 0
        types = self.t_tuple if self.has_teleport else None
        for _ in range(limit):
            if self.won(mask):
                return True
            cands = self.available(mask, unlocked, ice, mcnt, types)
            if not cands:
                return False
            cands.sort(key=lambda i: -self._move_score(mask, inv, wild, unlocked, ice, mcnt, types, i))
            i = cands[0]
            mask, inv, wild, unlocked, ice, mcnt, types, _chains = self.apply(
                mask, inv, wild, unlocked, ice, mcnt, types, i)
            if not self.won(mask) and sum(inv) + wild >= SLOT_CAP:
                return False
        return False

    def random_clear(self, trials=24, seed=7, limit=1000):
        """아무거나 집는 플레이어(무작위)의 승률 — 바닥 난이도 지표."""
        import random as _random
        rng = _random.Random(seed)
        wins = 0
        for _ in range(trials):
            mask = (1 << self.n) - 1
            inv = (0,) * NTYPES
            wild = 0
            unlocked = 0
            ice = tuple(self.ice0)
            mcnt = 0
            types = self.t_tuple if self.has_teleport else None
            ok = False
            for _step in range(limit):
                if self.won(mask):
                    ok = True
                    break
                cands = self.available(mask, unlocked, ice, mcnt, types)
                if not cands:
                    break
                i = cands[rng.randrange(len(cands))]
                mask, inv, wild, unlocked, ice, mcnt, types, _c = self.apply(
                    mask, inv, wild, unlocked, ice, mcnt, types, i)
                if not self.won(mask) and sum(inv) + wild >= SLOT_CAP:
                    break
            if ok:
                wins += 1
        return wins / float(trials)

    def shallow_clear(self, nodes=3000, seconds=1.2):
        """한 수 앞만 보는 봇 — 제한된 탐색으로 클리어하는지.

        실패하면 '몇 수 앞을 내다봐야 하는 판'이라는 뜻이다.
        """
        r = self.solve(node_limit=nodes, time_limit=seconds, need_path=False)
        return bool(r["solved"])

    def run_path(self, path):
        """저장된 해답 경로가 실제로 규칙을 지켜 클리어하는지 재생한다."""
        mask = (1 << self.n) - 1
        inv = (0,) * NTYPES
        wild = 0
        unlocked = 0
        ice = tuple(self.ice0)
        mcnt = 0
        types = self.t_tuple if self.has_teleport else None
        peak = 0
        for k, i in enumerate(path):
            if not (0 <= i < self.n) or not (mask >> i) & 1:
                return {"ok": False, "at": k, "why": "dead tile"}
            cands = self.available(mask, unlocked, ice, mcnt, types)
            if i not in cands:
                return {"ok": False, "at": k, "why": "not available"}
            tp = self.t[i] if types is None else types[i]
            added = 1 if (tp in self.cidx or tp == "rainbow") else 0
            peak = max(peak, sum(inv) + wild + added)
            mask, inv, wild, unlocked, ice, mcnt, types, _c = self.apply(
                mask, inv, wild, unlocked, ice, mcnt, types, i)
            if not self.won(mask) and sum(inv) + wild >= SLOT_CAP:
                return {"ok": False, "at": k, "why": "slots full"}
        return {"ok": self.won(mask), "at": len(path), "why": "" if self.won(mask) else "left",
                "peak": peak}

    def depth_stats(self):
        """겹침 깊이 — 한 자리에 몇 층이 쌓였고, 몇 개가 가려져 있는지."""
        above_n = [bin(self.above[i]).count("1") for i in range(self.n)]
        cells = {}
        for i in range(self.n):
            for c in (self.c[i], self.c[i] + 1):
                for r in (self.r[i], self.r[i] + 1):
                    cells.setdefault((c, r), set()).add(self.l[i])
        return {
            "max_layers": max((len(v) for v in cells.values()), default=0),
            "max_above": max(above_n) if above_n else 0,
            "covered": sum(1 for v in above_n if v),
            "mean_above": round(sum(above_n) / max(1, self.n), 2),
        }

    def teleport_quality(self, path):
        """해답 경로에서 순간이동 룬이 정말로 두 유물을 바꿋는지 → (쫍, 실제 교환).

        둘 중 하나가 이미 치워졌거나 두 유물의 종류가 같으면 룬은 그냥 사라진다.
        생성기는 (쫍 == 실제 교환) 인 판만 통과시킨다.
        """
        mask = (1 << self.n) - 1
        inv = (0,) * NTYPES
        wild = 0
        unlocked = 0
        ice = tuple(self.ice0)
        mcnt = 0
        types = self.t_tuple if self.has_teleport else None
        total = swapped = 0
        for i in path:
            if self.t[i] == "teleport":
                total += 1
                a, b = self.swap[i]
                if (mask >> a) & 1 and (mask >> b) & 1 and types[a] != types[b]:
                    swapped += 1
            mask, inv, wild, unlocked, ice, mcnt, types, _chains = self.apply(
                mask, inv, wild, unlocked, ice, mcnt, types, i)
        return total, swapped

    # ---------------------------------------------------------------- 탐색
    def _move_score(self, mask, inv, wild, unlocked, ice, mcnt, types, i):
        types = self.t_tuple if types is None else types
        tp = types[i]
        s = 0.0
        if tp in self.cidx:
            cnt = inv[self.cidx[tp]]
            s = 120.0 if cnt == 2 else (80.0 if cnt == 1 else 30.0)
        elif tp == "rainbow":
            s = 110.0 if (wild == 2 or 2 in inv) else 65.0
        elif tp == "key":
            col = self.keyc[i]
            ci = self.cidx.get(col)
            need = False
            if ci is not None and not (unlocked >> ci) & 1:
                j = 0
                while j < self.n:
                    if (mask >> j) & 1 and self.seal[j] == col:
                        need = True
                        break
                    j += 1
            s = 95.0 if need else 20.0
        elif tp == "bomb":
            s = 45.0
        elif tp == "teleport":
            s = 35.0
        # 이 타일을 치우면 새로 열리는 타일 수
        opened = 0
        rest = mask & ~(1 << i)
        m = rest
        while m:
            b = m & -m
            j = b.bit_length() - 1
            m ^= b
            if (mask & self.above[j]) and not (rest & self.above[j]):
                opened += 1
        return s + opened * 3.0

    def solve(self, node_limit=300000, time_limit=20.0, need_path=True):
        t0 = time.time()
        failed = set()
        self.nodes = 0
        path = []
        total_tiles = bin(self.base_mask).count("1")
        types0 = self.t_tuple if self.has_teleport else None
        use_chest = self.has_chest

        def state_key(mask, inv, wild, unlocked, ice, mcnt, types):
            key = (mask, inv, wild, unlocked, ice)
            if use_chest:
                key = key + (mcnt,)
            if self.has_teleport:
                key = key + (types,)
            return key

        def dfs(mask, inv, wild, unlocked, ice, mcnt, types, slots_peak):
            if self.won(mask):
                return True
            if sum(inv) + wild >= SLOT_CAP:
                return False
            self.nodes += 1
            if self.nodes > node_limit or (time.time() - t0) > time_limit:
                raise TimeoutError("node/time limit")

            cands = self.available(mask, unlocked, ice, mcnt, types)
            cands.sort(key=lambda i: -self._move_score(mask, inv, wild, unlocked, ice, mcnt, types, i))
            for i in cands:
                nmask, ninv, nwild, nun, nice, nmcnt, ntypes, chains = self.apply(
                    mask, inv, wild, unlocked, ice, mcnt, types, i)
                if not self.won(nmask) and sum(ninv) + nwild >= SLOT_CAP:
                    continue
                key = state_key(nmask, ninv, nwild, nun, nice, nmcnt, ntypes)
                if key in failed:
                    continue
                path.append(i)
                added = 1 if (self.t[i] in self.cidx or self.t[i] == "rainbow") else 0
                if dfs(nmask, ninv, nwild, nun, nice, nmcnt, ntypes, max(slots_peak, sum(inv) + wild + added)):
                    return True
                path.pop()
                failed.add(key)
            return False

        ice0 = tuple(self.ice0)
        solved = False
        try:
            solved = dfs((1 << self.n) - 1, (0,) * NTYPES, 0, 0, ice0, 0, types0, 0)
        except TimeoutError:
            solved = False

        # 경로의 슬롯 최고 사용량/매치 수 계산
        peak = 0
        inv = (0,) * NTYPES
        wild = 0
        unlocked = 0
        ice = tuple(self.ice0)
        mcnt = 0
        types = types0
        mask = (1 << self.n) - 1
        matches = 0
        picks = 0
        for i in path:
            tp = self.t[i] if types is None else types[i]
            added = 1 if (tp in self.cidx or tp == "rainbow") else 0
            if added:
                picks += 1
            peak = max(peak, sum(inv) + wild + added)
            mask, inv, wild, unlocked, ice, mcnt, types, chains = self.apply(
                mask, inv, wild, unlocked, ice, mcnt, types, i)
            if chains:
                matches += 1
        if not need_path:
            path = []
        return {
            "solved": solved,
            "moves": len(path),
            "peak": peak,
            "matches": matches,
            "picks": picks,
            "nodes": self.nodes,
            "seconds": round(time.time() - t0, 2),
            "path": path,
            "total_tiles": total_tiles,
        }


# --------------------------------------------------------------------- 검증
def find_data(explicit=None):
    if explicit:
        return explicit
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(here, "data", "stages.json")


def all_stages(data):
    """예전(1~20 단일 목록) · 새(easy/normal/hard) 데이터 모두 읽는다."""
    if isinstance(data.get("difficulties"), dict):
        out = []
        for name in DIFFICULTIES:
            for st in data["difficulties"].get(name, []):
                st = dict(st)
                st.setdefault("difficulty", name)
                out.append(st)
        return out
    out = []
    for st in data.get("stages", []):
        st = dict(st)
        st.setdefault("difficulty", "easy")
        st.setdefault("no", st.get("id"))
        out.append(st)
    return out


def verify(data_path, node_limit=300000, time_limit=20.0, only=None, diff=None):
    with open(data_path, "r", encoding="utf-8") as fp:
        data = json.load(fp)
    stages = all_stages(data)
    results = []
    for st in stages:
        sid = st.get("id")
        if only is not None and sid != only:
            continue
        if diff and st.get("difficulty") != diff:
            continue
        p = Puzzle(st)
        r = p.solve(node_limit=node_limit, time_limit=time_limit)
        r.update({"id": sid, "no": st.get("no"), "difficulty": st.get("difficulty"),
                  "name": st.get("name", ""), "tiles": p.n})
        # 저장된 해답을 실제 규칙으로 재생 — 이것만으로도 '풀 수 있음'의 증명이 된다
        sol = st.get("solution") or []
        if sol:
            rep = p.run_path(sol)
            r["plan_ok"] = bool(rep["ok"])
            if rep["ok"]:
                r["plan_peak"] = rep.get("peak", 0)
                if not r["solved"]:
                    r["solved"] = True
                    r["moves"] = len(sol)
                    r["peak"] = rep.get("peak", 0)
                    r["by_plan"] = True
            else:
                r["plan_error"] = rep
        results.append(r)
    return results


def stage_facts(p):
    """난이도 지표 — 타일 수·룬 종류·층 수·장애물 수."""
    return {
        "tiles": p.n,
        "base": sum(1 for t in p.t if t in BASE_TYPES),
        "base_kinds": len({t for t in p.t if t in BASE_TYPES}),
        "kinds": len(set(p.t)),
        "layers": len(set(p.l)),
        "gimmicks": sum(1 for t in p.t if t in ("bomb", "key", "rainbow", "teleport", "chest", "pin")),
        "seals": sum(1 for s in p.seal if s),
        "ice": sum(1 for v in p.ice0 if v),
    }


def print_stats(data_path, results):
    """세 난이도의 계단이 실제로 벌어져 있는지 한 눈에 보는 표."""
    with open(data_path, "r", encoding="utf-8") as fp:
        raw = json.load(fp)
    stages = {(s.get("difficulty"), s.get("no")): s for s in all_stages(raw)}
    print("")
    print("난이도 계단 (같은 번호끼리 비교)  — base=기본 룬 종류, layer=층, gim=특수·장애물")
    print("%-7s %4s %5s %5s %5s %5s %6s %6s %6s" % (
        "diff", "no", "tiles", "kinds", "base", "layer", "gim", "peak", "탐욕"))
    for d in DIFFICULTIES:
        for no in (1, 50, 100):
            st = stages.get((d, no))
            if not st:
                continue
            p = Puzzle(st)
            f = stage_facts(p)
            plan = st.get("solution") or []
            rep = p.run_path(plan)
            print("%-7s %4d %5d %5d %5d %5d %6d %6s %6s" % (
                d, no, f["tiles"], f["kinds"], f["base_kinds"], f["layers"], f["gimmicks"],
                rep.get("peak", "?"), "통과" if p.greedy_clear() else "실패"))
    print("")
    print("구간별 평균 · 봇 성적 (탐욕=한 수 앞만, 무작위=아무거나 집기)")
    print("%-7s %-9s %5s %5s %5s %4s %6s %8s %10s" % (
        "diff", "band", "tiles", "kinds", "layer", "gim", "peak", "탐욕통과", "무작위승률"))
    for d in DIFFICULTIES:
        for a, b in ((1, 20), (21, 45), (46, 70), (71, 100)):
            rows = []
            greedy = 0
            rand = 0.0
            for no in range(a, b + 1):
                st = stages.get((d, no))
                if not st:
                    continue
                p = Puzzle(st)
                f = stage_facts(p)
                plan = st.get("solution") or []
                rep = p.run_path(plan)
                rows.append((f, rep))
                greedy += 1 if p.greedy_clear() else 0
                rand += p.random_clear(trials=8)
            if not rows:
                continue
            n = len(rows)
            print("%-7s %3d-%-5d %5.1f %5.1f %5.1f %4.1f %6.1f %5d/%d %9.2f" % (
                d, a, b,
                sum(f["tiles"] for f, r in rows) / n,
                sum(f["kinds"] for f, r in rows) / n,
                sum(f["layers"] for f, r in rows) / n,
                sum(f["gimmicks"] for f, r in rows) / n,
                sum((r.get("peak") or 0) for f, r in rows) / n,
                greedy, n, rand / n))


def describe_tile(p, i):
    t = p.t[i]

    extra = ""
    if p.keyc[i]:
        extra = "(%s)" % p.keyc[i]
    if p.seal[i]:
        extra += "[seal:%s]" % p.seal[i]
    if p.ice0[i]:
        extra += "[ice:%d]" % p.ice0[i]
    if p.swap[i]:
        extra += "[swap:%s]" % (p.swap[i],)
    if t == "chest":
        extra += "[needs:%d]" % p.chest_need[i]
    if t == "pin":
        extra += "[pin:%s]" % bin(p.pin_need[i])
    return "#%02d %s%s L%d@(%d,%d)" % (i, t, extra, p.l[i], p.c[i], p.r[i])


def main(argv=None):
    ap = argparse.ArgumentParser(description="RUNEBREAK stage verifier")
    ap.add_argument("--data", default=None)
    ap.add_argument("--stage", type=int, default=None)
    ap.add_argument("--diff", default=None, choices=list(DIFFICULTIES))
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--limit", type=int, default=300000)
    ap.add_argument("--time", type=float, default=20.0)
    ap.add_argument("--path", action="store_true", help="print the solution path of each stage")
    ap.add_argument("--quiet", action="store_true", help="summary only")
    ap.add_argument("--stats", action="store_true", help="세 난이도 난이도 계따 표를 함께 출력")
    args = ap.parse_args(argv)

    data_path = find_data(args.data)
    if not os.path.exists(data_path):
        print("stages.json not found: %s" % data_path, file=sys.stderr)
        return 2

    results = verify(data_path, args.limit, args.time, args.stage, args.diff)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=1))
    else:
        print("RUNEBREAK — 스테이지 검증 (%s)" % os.path.relpath(data_path))
        print("=" * 80)
        if not args.quiet:
            print("%-9s %-4s %-18s %5s %6s %6s %7s %8s" % ("diff", "#", "name", "tiles", "moves", "peak", "nodes", "sec"))
            print("-" * 80)
        ok = True
        by_diff = {}
        for r in results:
            ok = ok and r["solved"]
            d = r["difficulty"] or "easy"
            s = by_diff.setdefault(d, {"ok": 0, "fail": 0, "moves": 0})
            if r["solved"]:
                s["ok"] += 1
                s["moves"] += r["moves"]
            else:
                s["fail"] += 1
            if not args.quiet:
                flag = "OK " if r["solved"] else "FAIL"
                print("%-9s %-4s %-18s %5d %6d %6d %7d %8.2f  %s" % (
                    d, r.get("no", ""), (r["name"] or "")[:18], r["tiles"], r["moves"], r["peak"],
                    r["nodes"], r["seconds"], flag))
        print("-" * 80)
        bad_plan = [r for r in results if r.get("plan_ok") is False]
        for d in DIFFICULTIES:
            if d in by_diff:
                s = by_diff[d]
                n = s["ok"] + s["fail"]
                print("  %-7s %3d/%3d solved  (평균 %.1f수)" % (d, s["ok"], n, s["moves"] / max(1, s["ok"])))
        if bad_plan:
            print("  !! 저장된 해답이 재생되지 않는 판: %s" % (
                [(r.get("difficulty"), r.get("no")) for r in bad_plan],), file=sys.stderr)
        print("TOTAL %d/%d stages solved" % (sum(1 for r in results if r["solved"]), len(results)))
        if not ok:
            print("!! 배포 금지: 풀 수 없는 스테이지가 있습니다.", file=sys.stderr)

        if args.stats:
            print_stats(data_path, results)

        if args.path or args.stage is not None:
            with open(data_path, "r", encoding="utf-8") as fp:
                data = json.load(fp)
            by_id = {s["id"]: s for s in all_stages(data)}
            for r in results:
                if not r["solved"]:
                    continue
                p = Puzzle(by_id[r["id"]])
                print("\n[stage %s/%s] 해답 %d수" % (r["difficulty"], r.get("no"), len(r["path"])))
                print("  " + " → ".join(describe_tile(p, i) for i in r["path"][:40]))
                if len(r["path"]) > 40:
                    print("  …")

    return 0 if all(r["solved"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
