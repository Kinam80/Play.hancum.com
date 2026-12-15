"""나사 풀기 퍼즐(Screw Jam) — 판 규칙과 솔버 (Python 쪽 사본)

게임 화면(js/app.js)이 쓰는 규칙과 **같은 규칙**을 파이썬으로 다시 적은 것입니다.
빌드(`bake-stages.py`)와 검사(`verify-stages.py`)가 이 모듈을 함께 씁니다.

규칙
  · 상자: 한 번에 2개 열림, 한 상자 3칸.
  · 임시 구멍: 5칸.
  · 나사를 누르면 → 열린 상자 중 같은 색이고 자리가 있으면 그 상자로,
    없으면 임시 구멍으로. 임시 구멍이 꽉 차서 넣을 곳이 없으면 누를 수 없다.
  · 상자가 3칸 차면 닫히고 다음 상자가 열린다. 그때 임시 구멍에 있던 같은 색
    나사는 저절로 상자로 올라간다.
  · 한 판을 잡고 있던 나사가 모두 빠지면 그 판은 떨어져 사라지고 아래층이 드러난다.
  · 임시 구멍이 꽉 찼는데 열린 상자에 넣을 수 있는 나사가 하나도 없으면 실패.
  · 나사가 하나도 남지 않으면 클리어.

좌표
  칸 단위(c, r) → 설계 좌표 (ORIGIN + CELL*c, ORIGIN + CELL*r). c·r 은 0.5 단위.
  판은 '부품 사각형'(칸 단위)의 합집합이거나, 원(칸 중심 + 반지름)이다.
  나사는 판마다 제 크기·홀짝에 맞춰 놓이므로, 크기가 다른 판끼리는 나사 자리가
  반 칸씩 어긋난다 → 위층 판이 아래층 나사를 정확히 덮는다.
"""

BOX_SLOTS = 3
ACTIVE_BOXES = 2
TEMP_SLOTS = 5

CELL = 55
ORIGIN = 40
PAD = 27          # 판이 칸 바깥으로 삐져나오는 여백 (CELL/2)
COVER_INSET = 10  # 이만큼 안쪽에 들어와야 '가린다'로 본다 (판 가장자리 나사 보호)
SCREW_INSET = 14  # 나사는 판 가장자리에서 이만큼 안쪽에만 놓인다
CIRCLE_R = 72

BOARD = ORIGIN * 2 + CELL * 6  # 410


def cell_x(c):
    return ORIGIN + CELL * float(c)


def part_rect(part):
    """[c0, r0, c1, r1] → 설계 좌표 사각형 (x0, y0, x1, y1)"""
    c0, r0, c1, r1 = part
    return (cell_x(c0) - PAD, cell_x(r0) - PAD, cell_x(c1) + PAD, cell_x(r1) + PAD)


def plate_bbox(plate):
    if plate.get("shape") == "circle":
        cc, rr, rad = plate["circle"]
        return (cell_x(cc) - rad, cell_x(rr) - rad, cell_x(cc) + rad, cell_x(rr) + rad)
    xs0, ys0, xs1, ys1 = [], [], [], []
    for part in plate["parts"]:
        x0, y0, x1, y1 = part_rect(part)
        xs0.append(x0); ys0.append(y0); xs1.append(x1); ys1.append(y1)
    return (min(xs0), min(ys0), max(xs1), max(ys1))


def contains(plate, x, y, inset=COVER_INSET):
    """(x, y) 가 판 안쪽(inset 만큼 들어온 곳)인가"""
    if plate.get("shape") == "circle":
        cc, rr, rad = plate["circle"]
        cx, cy = cell_x(cc), cell_x(rr)
        dx, dy = x - cx, y - cy
        return dx * dx + dy * dy <= (rad - inset) ** 2
    for part in plate["parts"]:
        x0, y0, x1, y1 = part_rect(part)
        if x0 + inset <= x <= x1 - inset and y0 + inset <= y <= y1 - inset:
            return True
    return False


def plate_cells(plate):
    """판이 덮는 칸 목록 (겹침 검사용)"""
    if plate.get("shape") == "circle":
        cc, rr, _rad = plate["circle"]
        return [(cc, rr)]
    cells = []
    for part in plate["parts"]:
        c0, r0, c1, r1 = part
        for c in range(int(c0), int(c1) + 1):
            for r in range(int(r0), int(r1) + 1):
                if (c, r) not in cells:
                    cells.append((c, r))
    return cells


def plate_screws(plate):
    """판 위 나사 자리 — 판 중심에 맞춘 한 칸 간격 격자 중 판 안쪽 점.
    돌려주는 값은 칸 단위 (x, y)."""
    x0, y0, x1, y1 = plate_bbox(plate)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    nx = int(round((x1 - x0) / CELL))
    ny = int(round((y1 - y0) / CELL))
    out = []
    for i in range(nx):
        px = cx + (i - (nx - 1) / 2.0) * CELL
        for j in range(ny):
            py = cy + (j - (ny - 1) / 2.0) * CELL
            if contains(plate, px, py, SCREW_INSET):
                out.append((round((px - ORIGIN) / CELL, 3), round((py - ORIGIN) / CELL, 3)))
    return out


# ------------------------------------------------------------------ 판 상태

class Board:
    """한 판의 상태 — 게임 화면과 같은 순서로 움직인다.

    temp_slots 를 주면 임시 구멍을 그만큼만 쓸 수 있는 판으로 본다.
    (빚을 때 '이 판은 임시 구멍 몇 칸이 있어야 풀리는가'를 재는 데 쓴다 —
     화면은 언제나 TEMP_SLOTS=5 로 둔다.)
    """

    def __init__(self, stage, temp_slots=None):
        self.stage = stage
        self.temp_slots = TEMP_SLOTS if temp_slots is None else temp_slots
        self.plates = stage["plates"]
        self.screws = stage["screws"]
        self.queue = stage["queue"]
        self.n = len(self.screws)
        self.taken = [False] * self.n
        self.fallen = [False] * len(self.plates)
        self.pl_screws = [[] for _ in self.plates]
        for i, s in enumerate(self.screws):
            self.pl_screws[s["plate"]].append(i)
        # 이 나사를 가릴 수 있는(위층) 판
        self.cover = [[] for _ in range(self.n)]
        for i, s in enumerate(self.screws):
            x, y = cell_x(s["x"]), cell_x(s["y"])
            lay = self.plates[s["plate"]]["layer"]
            for pi, p in enumerate(self.plates):
                if p["layer"] > lay and contains(p, x, y):
                    self.cover[i].append(pi)
        self.boxes = [[self.queue[k], 0] for k in range(len(self.queue))]
        self.temp = []
        self.moves = 0
        self.status = "play"       # play | win | fail
        self.max_temp = 0

    # -- 읽기 ---------------------------------------------------------
    def open_boxes(self):
        return [k for k in range(len(self.boxes)) if self.boxes[k][1] < BOX_SLOTS][:ACTIVE_BOXES]

    def visible(self, i):
        if self.taken[i]:
            return False
        for p in self.cover[i]:
            if not self.fallen[p]:
                return False
        return True

    def placeable(self, color):
        for k in self.open_boxes():
            if self.boxes[k][0] == color and self.boxes[k][1] < BOX_SLOTS:
                return True
        return False

    def can_tap(self, i):
        """지금 누를 수 있는 나사인가 (가려지지 않았고, 갈 곳이 있는가)"""
        if self.status != "play" or not self.visible(i):
            return False
        if self.placeable(self.screws[i]["color"]):
            return True
        return len(self.temp) < self.temp_slots

    def candidates(self):
        return [i for i in range(self.n) if self.can_tap(i)]

    def dead(self):
        """임시 구멍이 꽉 찼고 열린 상자에 넣을 나사가 하나도 없음"""
        if len(self.temp) < self.temp_slots:
            return False
        return not any(self.placeable(self.screws[i]["color"]) for i in range(self.n) if self.visible(i))

    # -- 움직이기 -----------------------------------------------------
    def tap(self, i):
        """나사 하나 누르기. {'dest': 'box'|'temp', 'box': k, 'moved': [...], 'fall': plate|None}"""
        if not self.can_tap(i):
            return None
        s = self.screws[i]
        color = s["color"]
        self.taken[i] = True
        self.moves += 1
        dest, k = "temp", None
        for b in self.open_boxes():
            if self.boxes[b][0] == color and self.boxes[b][1] < BOX_SLOTS:
                dest, k = "box", b
                self.boxes[b][1] += 1
                break
        if dest == "temp":
            self.temp.append(color)
            self.max_temp = max(self.max_temp, len(self.temp))
        # 판 떨어짐
        fell = None
        pi = s["plate"]
        if all(self.taken[t] for t in self.pl_screws[pi]):
            self.fallen[pi] = True
            fell = pi
        # 임시 구멍 → 새로 열린 상자로 저절로
        moved = []
        while True:
            did = False
            for b in self.open_boxes():
                if self.boxes[b][1] < BOX_SLOTS:
                    for ti, c in enumerate(self.temp):
                        if c == self.boxes[b][0]:
                            self.temp.pop(ti)
                            self.boxes[b][1] += 1
                            moved.append((b, c))
                            did = True
                            break
                if did:
                    break
            if not did:
                break
        if all(self.taken):
            self.status = "win"
        elif self.dead():
            self.status = "fail"
        return {"dest": dest, "box": k, "color": color, "moved": moved, "fall": fell}

    def untap(self, i, info):
        """tap() 되돌리기 (솔버 전용)

        임시 구멍은 '마지막 칸'이 아니라 **그때 넣은 색**을 하나 덜어 낸다 —
        사이에 자동 이동이 일어나면 칸 순서가 바뀌어 마지막 칸을 지우면 색이 어긋난다.
        """
        self.moves -= 1
        for b, c in reversed(info["moved"]):
            self.boxes[b][1] -= 1
            self.temp.append(c)
        if info["dest"] == "box":
            self.boxes[info["box"]][1] -= 1
        else:
            want = info.get("color")
            for k in range(len(self.temp) - 1, -1, -1):
                if self.temp[k] == want:
                    self.temp.pop(k)
                    break
        if info["fall"] is not None:
            self.fallen[info["fall"]] = False
        self.taken[i] = False
        self.status = "play"


class Cap(Exception):
    pass


def solve(stage, cap=400000, temp_slots=None):
    """나사 번호 순서(누르는 차례)를 찾는다. 못 찾으면 (None, 노드 수)."""
    b = Board(stage, temp_slots)
    n = b.n
    path = []
    seen = set()
    nodes = [0]

    def key():
        m = 0
        for i in range(n):
            if b.taken[i]:
                m |= 1 << i
        return (m, tuple(x[1] for x in b.boxes), tuple(sorted(b.temp)))

    def order_candidates():
        out = []
        for i in b.candidates():
            s = b.screws[i]
            last = all(b.taken[t] for t in b.pl_screws[s["plate"]] if t != i)
            if b.placeable(s["color"]):
                out.append((0 if last else 1, i))
            else:
                out.append((2 if last else 3, i))
        out.sort()
        return [i for _k, i in out]

    def rec():
        nodes[0] += 1
        if nodes[0] > cap:
            raise Cap()
        if b.status == "win":
            return True
        k = key()
        if k in seen:
            return False
        cands = order_candidates()
        if not cands:
            seen.add(k)
            return False
        for i in cands:
            info = b.tap(i)
            if info is None:
                continue
            path.append(i)
            if b.status == "win":
                return True
            if b.status == "play" and rec():
                return True
            path.pop()
            b.untap(i, info)
        seen.add(k)
        return False

    try:
        if rec():
            return path, nodes[0]
    except Cap:
        return None, nodes[0]
    return None, nodes[0]


def solve_fast(stage, cap=120000, temp_slots=None):
    """빠른 솔버 — 같은 색·같은 효과의 수를 하나만 본다(대칭 가지치기).

    정답이 있으면 반드시 진짜 정답을 돌려준다(찾은 차례를 replay 로 다시 확인해야 한다).
    다만 대칭을 쳐내므로 '정답이 없음'을 증명하지는 못한다 — 빚을 때 난이도(임시 구멍을
    몇 칸 써야 풀리는가)를 재는 데 쓴다. 시간이 정해져 있어 큰 판에서도 멈춘다.
    """
    b = Board(stage, temp_slots)
    n = b.n
    path = []
    seen = set()
    nodes = [0]

    def key():
        m = 0
        for i in range(n):
            if b.taken[i]:
                m |= 1 << i
        return (m, tuple(x[1] for x in b.boxes), tuple(sorted(b.temp)))

    def order_candidates():
        best = {}
        for i in b.candidates():
            s = b.screws[i]
            own = b.pl_screws[s["plate"]]
            left = sum(1 for t in own if not b.taken[t])
            last = left == 1
            place = b.placeable(s["color"])
            g = (s["color"], last, place)
            score = (0 if place else 1, 0 if last else 1, left, i)
            if g not in best or score < best[g][0]:
                best[g] = (score, i)
        out = sorted(best.values())
        return [i for _s, i in out]

    def rec():
        nodes[0] += 1
        if nodes[0] > cap:
            raise Cap()
        if b.status == "win":
            return True
        k = key()
        if k in seen:
            return False
        cands = order_candidates()
        if not cands:
            seen.add(k)
            return False
        for i in cands:
            info = b.tap(i)
            if info is None:
                continue
            path.append(i)
            if b.status == "win":
                return True
            if b.status == "play" and rec():
                return True
            path.pop()
            b.untap(i, info)
        seen.add(k)
        return False

    try:
        if rec():
            return path, nodes[0]
    except Cap:
        return None, nodes[0]
    return None, nodes[0]


def replay(stage, order, temp_slots=None):
    """주어진 차례가 실제로 클리어까지 가는지 다시 해 본다. (ok, 이유)"""
    b = Board(stage, temp_slots)
    for step, i in enumerate(order):
        if b.status != "play":
            return False, "step %d: status=%s" % (step, b.status)
        if not b.can_tap(i):
            return False, "step %d: screw %d cannot be tapped (visible=%s temp=%d)" % (
                step, i, b.visible(i), len(b.temp))
        b.tap(i)
    if b.status != "win":
        return False, "end status=%s taken=%d/%d" % (b.status, sum(b.taken), b.n)
    return True, "win in %d taps (max temp %d)" % (len(order), b.max_temp)


def structural_check(stage):
    """판 데이터 자체의 검사 — 겹침·색 수·상자 수 등"""
    problems = []
    plates = stage["plates"]
    screws = stage["screws"]
    queue = stage["queue"]
    if len(screws) != len(queue) * BOX_SLOTS:
        problems.append("screws %d != boxes %d × 3" % (len(screws), len(queue)))
    counts = {}
    for s in screws:
        counts[s["color"]] = counts.get(s["color"], 0) + 1
    for c, k in counts.items():
        if k % BOX_SLOTS:
            problems.append("color %d count %d not multiple of 3" % (c, k))
    qcount = {}
    for c in queue:
        qcount[c] = qcount.get(c, 0) + 1
    for c, k in counts.items():
        if qcount.get(c, 0) != k // BOX_SLOTS:
            problems.append("color %d: queue %d boxes, needs %d" % (c, qcount.get(c, 0), k // BOX_SLOTS))
    for c in qcount:
        if c not in counts:
            problems.append("queue color %d has no screws" % c)
    # 나사 자리
    for i, s in enumerate(screws):
        p = plates[s["plate"]]
        x, y = cell_x(s["x"]), cell_x(s["y"])
        if not contains(p, x, y, 4):
            problems.append("screw %d at (%.2f,%.2f) outside plate %d" % (i, s["x"], s["y"], s["plate"]))
        if not (-0.6 <= s["x"] <= 6.6 and -0.6 <= s["y"] <= 6.6):
            problems.append("screw %d out of board" % i)
    # 나사끼리 너무 가깝지 않게 (같이 보이는 나사끼리만 — 위층 판에 가려지는
    # 아래층 나사는 그 판이 떨어질 때 이미 빠져 있으므로 겹쳐 보이지 않는다)
    for i in range(len(screws)):
        for j in range(i + 1, len(screws)):
            pi, pj = plates[screws[i]["plate"]], plates[screws[j]["plate"]]
            if pi["layer"] != pj["layer"]:
                hi, lo = (pi, pj) if pi["layer"] > pj["layer"] else (pj, pi)
                lo_s = screws[i] if lo is pi else screws[j]
                if contains(hi, cell_x(lo_s["x"]), cell_x(lo_s["y"])):
                    continue
            dx = cell_x(screws[i]["x"]) - cell_x(screws[j]["x"])
            dy = cell_x(screws[i]["y"]) - cell_x(screws[j]["y"])
            if dx * dx + dy * dy < 26 * 26:
                problems.append("screws %d·%d too close (%.1f)" % (i, j, (dx * dx + dy * dy) ** 0.5))
    # 판마다 나사가 하나 이상
    for pi in range(len(plates)):
        if not any(s["plate"] == pi for s in screws):
            problems.append("plate %d has no screw" % pi)
    # 같은 층 판끼리 겹치지 않게
    for a in range(len(plates)):
        for b2 in range(a + 1, len(plates)):
            if plates[a]["layer"] != plates[b2]["layer"]:
                continue
            inter = set(plate_cells(plates[a])) & set(plate_cells(plates[b2]))
            if inter:
                problems.append("plates %d·%d same layer overlap at %s" % (a, b2, sorted(inter)[:3]))
    b = Board(stage)
    if not any(b.visible(i) for i in range(b.n)):
        problems.append("no visible screw at start")
    return problems
