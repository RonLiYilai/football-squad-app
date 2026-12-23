import { AUCTION, GROUP_LABEL, groupOf } from "./data.js";
import { api } from "./api.js";
import { assignmentMode, seatLeft, squadFull } from "./auction-rules.js";
import { esc, faceHtml } from "./util.js";

const STORAGE_KEY = "squad-auction-v1";
const SIDES = ["a", "b"];
const SLOT_PLAN = [
  ["GK", "门将"],
  ["DEF", "后卫"],
  ["MID", "中场"],
  ["MID", "中场"],
  ["FWD", "前锋"],
  ["FWD", "前锋"],
];

function emptyGame() {
  return {
    phase: "setup",
    clubs: [],
    sides: {
      a: { name: "甲方", money: AUCTION.budget, squad: [] },
      b: { name: "乙方", money: AUCTION.budget, squad: [] },
    },
    used: [],
    current: null,
    mode: null,
    autoSide: null,
    bids: { a: null, b: null },
    message: "",
  };
}

function keepLocalPhoto(player) {
  if (player && player.photo && !String(player.photo).startsWith("/pictures/players/")) player.photo = "";
}

function loadGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !saved.sides?.a || !saved.sides?.b) return emptyGame();
    const game = { ...emptyGame(), ...saved, sides: { a: { ...emptyGame().sides.a, ...saved.sides.a }, b: { ...emptyGame().sides.b, ...saved.sides.b } } };
    keepLocalPhoto(game.current);
    SIDES.forEach((id) => (game.sides[id].squad || []).forEach(keepLocalPhoto));
    return game;
  } catch {
    return emptyGame();
  }
}

export function initAuction() {
  const root = document.querySelector("#auction");
  let game = loadGame();
  let pool = [];
  let busy = false;

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  }

  function clearSaved() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function sideName(id) {
    return game.sides[id].name || (id === "a" ? "甲方" : "乙方");
  }

  function slotsOf(squad) {
    const buckets = { GK: [], DEF: [], MID: [], FWD: [] };
    squad.forEach((player) => buckets[groupOf(player.role)].push(player));
    return SLOT_PLAN.map(([group, label]) => ({ group, label, player: buckets[group].shift() || null }));
  }

  function draw() {
    const used = new Set(game.used);
    const open = pool.filter((player) => {
      if (used.has(player.id)) return false;
      const group = groupOf(player.role);
      return SIDES.some((id) => seatLeft(game.sides[id].squad, group, AUCTION.seats) > 0);
    });
    if (!open.length) return null;
    const weighted = [];
    open.forEach((player) => {
      const group = groupOf(player.role);
      const weight = SIDES.reduce((sum, id) => sum + seatLeft(game.sides[id].squad, group, AUCTION.seats), 0);
      for (let i = 0; i < weight; i += 1) weighted.push(player);
    });
    return weighted[Math.floor(Math.random() * weighted.length)];
  }

  function present(player) {
    let current = player;
    while (current) {
      const group = groupOf(current.role);
      const mode = assignmentMode(game.sides, group, AUCTION.seats, AUCTION.autoPrice);
      if (mode.type === "broke" || mode.type === "none") {
        game.used.push(current.id);
        current = draw();
        continue;
      }
      game.current = current;
      game.bids = { a: null, b: null };
      game.mode = mode.type;
      game.autoSide = mode.type === "auto" ? mode.side : null;
      game.phase = "bidding";
      if (mode.type === "auto") {
        const other = mode.side === "a" ? "b" : "a";
        game.message = `${sideName(other)}的${GROUP_LABEL[group]}已满，这名球员以 ${AUCTION.autoPrice} 块归${sideName(mode.side)}。`;
      } else {
        game.message = "口头竞价。填成交价，点赢得的那一方。";
      }
      return;
    }
    game.phase = "done";
    game.current = null;
    game.message = "没有还能买下的球员了。";
  }

  function finishIfNeeded() {
    const bothFull = SIDES.every((id) => squadFull(game.sides[id].squad, AUCTION.seats));
    if (bothFull) {
      game.phase = "done";
      game.current = null;
      game.message = "两边的名额都满了。";
      return true;
    }
    return false;
  }

  function nextCard() {
    if (finishIfNeeded()) return;
    const player = draw();
    if (!player) {
      game.phase = "done";
      game.current = null;
      game.message = "豪门名单里没有还能放入空位的球员了。";
      return;
    }
    present(player);
  }

  function loadPhoto(player) {
    if (!player || player.passed || !player.name) return;
    api("/api/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ players: [{ id: player.id, name: player.name }] }),
    }).then((data) => {
      const next = data.players?.[0];
      if (!next) return;
      player.photo = next.photo || "";
      save();
      if (game.phase === "reveal" && game.current?.id === player.id) render();
    }).catch(() => {});
  }

  function give(sideId, player, price) {
    const side = game.sides[sideId];
    side.money -= price;
    side.squad.push(player);
    game.used.push(player.id);
    game.phase = "reveal";
    game.message = `${sideName(sideId)}以 ${price} 块得到这名球员。`;
    loadPhoto(player);
  }

  async function ensurePool() {
    if (pool.length) return;
    const data = await api("/api/auction-pool");
    pool = data.players || [];
    game.clubs = data.clubs || [];
  }

  function badgeHtml(player) {
    if (!player?.badge) return `<span class="auc-badge-fallback">队徽</span>`;
    return `<img src="${esc(player.badge)}" alt="" />`;
  }

  function sideHtml(id) {
    const side = game.sides[id];
    const slots = slotsOf(side.squad);
    return `
      <section class="auc-side" data-side="${id}">
        <header>
          <h2>${esc(side.name)}</h2>
          <p class="auc-money">${side.money}<span> 块</span></p>
        </header>
        <ol class="auc-slots">
          ${slots.map((slot) => `
            <li class="${slot.player ? "is-filled" : ""}">
              <span>${slot.label}</span>
              <b>${slot.player ? esc(slot.player.shortName || slot.player.name) : "空"}</b>
            </li>
          `).join("")}
        </ol>
      </section>`;
  }

  function stageHtml() {
    if (game.phase === "setup") {
      return `
        <form class="auc-setup" id="aucSetup">
          <p class="eyebrow">双人盲盒</p>
          <h2>竞价购入</h2>
          <p class="auc-lead">两人各有 ${AUCTION.budget} 块，名额是 1 名门将、1 名后卫、2 名中场、2 名前锋。每轮只公布队徽和位置，口头竞价后填上成交价。</p>
          <p class="auc-lead">某一位置只剩一方还有空位时，不竞价，以 ${AUCTION.autoPrice} 块直接归该方。</p>
          ${game.message ? `<p class="auc-lead is-error">${esc(game.message)}</p>` : ""}
          <label>左边的人<input name="nameA" maxlength="8" value="${esc(game.sides.a.name)}" /></label>
          <label>右边的人<input name="nameB" maxlength="8" value="${esc(game.sides.b.name)}" /></label>
          <button type="submit" class="btn btn-lime">开始</button>
        </form>`;
    }
    if (game.phase === "loading") {
      return `<div class="auc-setup"><p class="auc-lead">正在读取豪门大名单…</p></div>`;
    }
    if (game.phase === "done") {
      return `
        <div class="auc-setup">
          <p class="eyebrow">本局结束</p>
          <h2>${esc(game.message)}</h2>
          <p class="auc-lead">${esc((game.clubs || []).join("、"))}</p>
          <button type="button" class="btn btn-lime" id="aucRestart">再来一局</button>
        </div>`;
    }
    const player = game.current;
    const concealed = game.phase === "bidding" || player?.passed;
    const group = player ? GROUP_LABEL[groupOf(player.role)] : "";
    return `
      <div class="auc-box">
        <p class="eyebrow">${player?.passed ? "流拍" : (concealed ? "盲盒" : "揭晓")}</p>
        <div class="auc-crest">${concealed ? badgeHtml(player) : faceHtml(player) || badgeHtml(player)}</div>
        ${concealed ? `<p class="auc-pos">${esc(group)}</p>` : `
          <p class="auc-pos">${esc(player.shortName || player.name)}</p>
          <p class="auc-meta">${esc(player.team)} · ${esc(group)}${player.number ? ` · ${esc(player.number)}号` : ""}</p>
        `}
        <p class="auc-lead">${esc(game.message)}</p>
        ${game.phase === "bidding" && game.mode === "bid" ? `
          <form class="auc-deal" id="aucDeal">
            <input class="auc-input" name="price" type="number" inputmode="numeric" min="1" step="1" placeholder="成交价" aria-label="成交价" autofocus />
            <div class="auc-deal-actions">
              <button type="submit" class="btn btn-lime" data-winner="a">${esc(sideName("a"))}</button>
              <button type="submit" class="btn btn-lime" data-winner="b">${esc(sideName("b"))}</button>
            </div>
          </form>
          <button type="button" class="btn btn-ghost" id="aucPass">都不要</button>
        ` : ""}
        ${game.phase === "bidding" && game.mode === "auto" ? `<button type="button" class="btn btn-lime" id="aucTake">揭晓</button>` : ""}
        ${game.phase === "reveal" ? `<button type="button" class="btn btn-lime" id="aucNext">下一轮</button>` : ""}
        <button type="button" class="btn btn-ghost" id="aucRestart">重开</button>
      </div>`;
  }

  function render() {
    const live = game.phase === "bidding" || game.phase === "reveal";
    root.innerHTML = live ? `
      <div class="auc-board">
        ${sideHtml("a")}
        ${stageHtml()}
        ${sideHtml("b")}
      </div>
      <p class="auc-clubs">本局来自：${esc((game.clubs || []).join("、"))}</p>
    ` : stageHtml();
    const price = root.querySelector("#aucDeal input");
    if (price) price.focus();
  }

  async function start(names) {
    if (busy) return;
    busy = true;
    game = emptyGame();
    game.sides.a.name = names.a || "甲方";
    game.sides.b.name = names.b || "乙方";
    game.phase = "loading";
    pool = [];
    render();
    try {
      await ensurePool();
      if (!pool.length) throw new Error("没有抽到豪门球员");
      nextCard();
      save();
    } catch (error) {
      game.phase = "setup";
      game.message = error.message;
    } finally {
      busy = false;
      render();
    }
  }

  function resume() {
    if (game.phase === "setup" || game.phase === "done") return;
    ensurePool()
      .then(() => {
        if (game.phase === "bidding" && game.mode === "bid") {
          game.message = "口头竞价。填成交价，点赢得的那一方。";
        }
        if (game.phase === "bidding" && !game.current) nextCard();
        if (game.phase === "reveal" && game.current && !game.current.passed) loadPhoto(game.current);
        save();
        render();
      })
      .catch((error) => {
        game.message = error.message;
        render();
      });
  }

  root.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.id === "aucSetup") {
      event.preventDefault();
      const data = new FormData(form);
      start({ a: String(data.get("nameA") || "").trim(), b: String(data.get("nameB") || "").trim() });
      return;
    }
    if (form.id !== "aucDeal" || game.phase !== "bidding" || game.mode !== "bid") return;
    event.preventDefault();
    const winner = event.submitter?.dataset.winner;
    if (winner !== "a" && winner !== "b") return;
    const raw = Number(new FormData(form).get("price"));
    const cap = game.sides[winner].money;
    if (!Number.isInteger(raw) || raw < 1 || raw > cap) {
      game.message = `成交价要是 1 到 ${cap} 的整数。`;
      render();
      return;
    }
    give(winner, game.current, raw);
    save();
    render();
  });

  root.addEventListener("click", (event) => {
    if (event.target.closest("#aucPass") && game.phase === "bidding" && game.mode === "bid" && game.current) {
      game.used.push(game.current.id);
      game.phase = "reveal";
      game.message = "双方都不要。这名球员离开本局，身份仍不公开。";
      game.current = { ...game.current, passed: true };
      save();
      render();
      return;
    }
    if (event.target.closest("#aucTake") && game.phase === "bidding" && game.mode === "auto" && game.current) {
      give(game.autoSide, game.current, AUCTION.autoPrice);
      save();
      render();
      return;
    }
    if (event.target.closest("#aucNext")) {
      nextCard();
      save();
      render();
      return;
    }
    if (event.target.closest("#aucRestart")) {
      game = emptyGame();
      pool = [];
      clearSaved();
      render();
    }
  });

  render();
  resume();
  return { render };
}
