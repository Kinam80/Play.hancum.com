#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MERGE KINGDOM 진행 시뮬레이션 — 사람 대신 1000번 플레이해 본다.
합성·생산·건설·퀘스트·판매를 반복하며 진행이 막히는 곳(교착)이 없는지 본다.

    LD_LIBRARY_PATH=... python3 tools/simulate.py
"""
import functools
import http.server
import json
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = "/workspace/Play.hancum.com"

SIM = r"""
(steps) => {
  const E = MK.Engine, D = MK.Data;
  const log = [];
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

  const P = D.PRODUCERS;
  const value = (id) => D.ITEMS[id].sell;

  function findPairs() {
    const byId = {};
    E.state.board.forEach((it, i) => { if (it) (byId[it.id] = byId[it.id] || []).push(i); });
    // 다음에 지을 건물의 재료는 남겨 둔다 (사람처럼 아껴 쓰기)
    const reserve = {};
    D.BUILDINGS.forEach((b) => {
      if (E.state.buildings[b.id]) return;
      const chk = E.canBuild(b.id);
      if (chk.reason && chk.reason !== 'gold' && chk.reason !== 'mats') return;
      const cost = chk.cost || E.buildCost(b.id, E.state.buildings[b.id] || 0);
      (cost.mats || []).forEach((m) => { reserve[m.id] = (reserve[m.id] || 0) + m.n; });
    });
    const out = [];
    Object.keys(byId).forEach((id) => {
      if (!D.ITEMS[id].mergeTo) return;
      const cells = byId[id];
      if (cells.length < 2) return;
      const need = reserve[id] || 0;
      if (cells.length <= need) return; // 이 단계 그대로 써야 하는 재료
      out.push({ id, cells, tier: D.ITEMS[id].tier });
    });
    out.sort((a, b) => a.tier - b.tier);
    return out;
  }

  let produced = 0, merges = 0, builds = 0, claims = 0, sells = 0, blocked = 0;
  for (let step = 0; step < steps; step++) {
    const q = E.quest();
    if (q.ready) { const r = E.claimQuest(); if (r.ok) claims++; continue; }

    // 1) 지을 수 있는 건물이 있으면 먼저 짓는다
    let built = false;
    for (const b of D.BUILDINGS) {
      if (E.state.buildings[b.id]) continue;
      const chk = E.canBuild(b.id);
      if (chk.ok) { E.build(b.id); builds++; built = true; break; }
    }
    if (built) continue;

    // 1-0) 주택/본성 업그레이드 (주민·생산력)
    for (const id of ['house', 'keep', 'farm', 'sawmill', 'quarry']) {
      if (!E.state.buildings[id]) continue;
      const up = E.canUpgrade(id);
      if (up.ok) { E.upgrade(id); builds++; built = true; break; }
    }
    if (built) continue;

    // 1-1) 재료가 모자라 막힌 건물이 있으면 장터에서 기본 재료를 산다
    let bought = false;
    for (const b of D.BUILDINGS) {
      if (E.state.buildings[b.id] || E.state.level < b.req) continue;
      const chk = E.canBuild(b.id);
      if (chk.reason === 'mats' && chk.cost) {
        const need = chk.cost.mats.find((m) => (chk.mats[m.id] || {}).have < m.n);
        if (need) {
          const shopRow = E.shopItems.find((x) => x.id === need.id);
          if (shopRow && E.state.gold >= shopRow.price && E.state.board.filter((x) => !x).length > 4) {
            E.buy(need.id); bought = true; break;
          }
        }
      }
    }
    if (bought) continue;

    // 2) 합성 가능한 짝이 있으면 합친다 (높은 단계 우선)
    const pairs = findPairs();
    if (pairs.length) {
      const p = pairs[pairs.length - 1];
      const r = E.moveOrMerge(p.cells[0], p.cells[1]);
      if (r.ok) { merges++; continue; }
    }

    // 3) 생산
    const open = P.filter((p) => E.isProducerOpen(E.state, p.id));
    const ready = open.filter((p) => (E.state.producers[p.id] || {}).charges > 0);
    const free = E.state.board.filter((x) => !x).length;
    if (free > 6 && ready.length && E.energy() >= ready[0].energy) {
      const pick = ready[Math.floor(rnd() * ready.length)];
      const r = E.produce(pick.id);
      if (r.ok) { produced++; continue; }
    }

    // 3-1) 지역 개방 시도
    for (const r of D.REGIONS) {
      const chk = E.canUnlockRegion(r.id);
      if (chk.ok) { E.unlockRegion(r.id); built = true; break; }
    }
    if (built) continue;

    // 4) 자리가 없으면 낮은 단계 아이템을 팔거나 보관
    if (free <= 6) {
      let worst = -1, worstV = 1e9;
      E.state.board.forEach((it, i) => {
        if (!it) return;
        const v = value(it.id);
        if (v < worstV) { worstV = v; worst = i; }
      });
      if (worst >= 0) {
        if (E.state.storage.length < E.storageCap()) E.storeItem(worst);
        else { E.sell(worst); sells++; }
        continue;
      }
    }

    // 5) 할 일이 없으면 에너지가 찰 때까지 기다리는 대신 시간을 밀어 준다
    //    (오프라인 충전과 같은 효과)
    blocked++;
    const s = E.state;
    s.energy = Math.min(D.BALANCE.energyMax, s.energy + 6);
    s.energyTs = Date.now();
    D.PRODUCERS.forEach((p) => {
      const st = s.producers[p.id];
      if (!st) return;
      if (st.charges < p.max) st.charges = Math.min(p.max, st.charges + 1);
    });
  }

  const s = E.state;
  return {
    step: steps, level: s.level, xp: s.xp, gold: s.gold, questIdx: s.questIdx,
    questId: (MK.Data.QUESTS[s.questIdx] || {}).id, questText: (MK.Data.QUESTS[s.questIdx] || {}).text,
    buildings: s.buildings, residents: E.residents(), regions: s.regions,
    filled: s.board.filter(Boolean).length, discovered: Object.keys(s.discovered).length,
    produced, merges, builds, claims, sells, blocked, bestTier: s.stats.bestTier,
    log
  };
}
"""


def main():
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    port = httpd.server_address[1]

    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR", e))
        page.goto("http://127.0.0.1:%d/games/merge-kingdom/" % port, wait_until="networkidle")
        page.wait_for_timeout(600)
        for steps in (300, 900, 2000, 4000):
            page.evaluate("""() => {
              MK.Store.clear();
              MK.Engine.set(MK.Engine.newState());
              MK.UI.renderAll();
            }""")
            page.wait_for_timeout(300)
            res = page.evaluate(SIM, steps)
            print("\n=== %d 수 ===" % steps)
            for k in ("level", "questIdx", "questId", "questText", "gold", "buildings",
                      "residents", "regions", "filled", "discovered", "produced",
                      "merges", "builds", "claims", "sells", "blocked", "bestTier"):
                print("  %-12s %s" % (k, json.dumps(res[k], ensure_ascii=False)))
        b.close()
    httpd.shutdown()


if __name__ == "__main__":
    main()
