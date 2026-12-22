import { FORMATIONS, LEAGUES, ROLE_LABEL, groupOf } from "./data.js";
import { api } from "./api.js";
import { savePitchImage } from "./save-pitch.js";
import { esc, faceHtml, nationName, tokenName } from "./util.js";

export function initLineup(store, hooks) {
  const { state, catalog } = store;
  let requestToken = 0;
  let searchTimer = 0;

  const els = {
    formationBar: document.querySelector("#formationBar"),
    pitch: document.querySelector("#pitch"),
    bench: document.querySelector("#bench"),
    benchCount: document.querySelector("#benchCount"),
    dossier: document.querySelector("#dossier"),
    leagueFilters: document.querySelector("#leagueFilters"),
    teamSelect: document.querySelector("#teamSelect"),
    library: document.querySelector("#library"),
    libStatus: document.querySelector("#libStatus"),
    search: document.querySelector("#search"),
    tactics: document.querySelector("#tactics"),
    picker: document.querySelector("#picker"),
    openPicker: document.querySelector("#openPicker"),
    pickConfirm: document.querySelector("#pickConfirm"),
    pickConfirmName: document.querySelector("#pickConfirmName"),
  };

  function renderFormationBar() {
    els.formationBar.innerHTML = Object.keys(FORMATIONS).map((name) => `
      <button type="button" class="chip ${name === state.formation ? "is-active" : ""}" data-formation="${name}">${name}</button>
    `).join("");
  }

  function renderPitch() {
    els.pitch.innerHTML = store.slots().map((slot) => {
      const player = store.playerById(state.lineup[slot.id]);
      const selected = state.selectedSlot === slot.id ? "is-selected" : "";
      const style = `left:${slot.x}%;top:${slot.y}%`;
      if (!player) {
        return `
          <button type="button" class="slot empty ${selected}" style="${style}" data-slot="${slot.id}" aria-label="${esc(ROLE_LABEL[slot.role])}">
            <span class="pitch-card"></span>
          </button>`;
      }
      return `
        <button type="button" class="slot ${selected}" style="${style}" data-slot="${slot.id}" data-player="${player.id}" draggable="true">
          <span class="pitch-card ${slot.role === "GK" ? "is-gk" : ""}">
            <span class="pitch-photo">${faceHtml(player)}</span>
            <span class="player-name">${esc(tokenName(player))}</span>
          </span>
        </button>`;
    }).join("");
  }

  function renderBench() {
    const bench = state.players.filter((player) => !store.lineupIds().has(player.id));
    els.benchCount.textContent = bench.length ? `${bench.length} 人可拖到球场` : "点选球员加入";
    els.bench.innerHTML = bench.map((player) => `
      <button type="button" class="bench-card" draggable="true" data-player="${player.id}">
        <span class="num">${faceHtml(player) || esc(player.number || "·")}</span>
        <b>${esc(player.shortName || player.name)}</b>
        <span>${esc(player.team)} · ${esc(ROLE_LABEL[player.role])}</span>
      </button>
    `).join("") || `<p class="empty-copy">还没有替补。点右上角「选球员」，点一名球员就会出现在这里。</p>`;
  }

  function renderDossier() {
    const slot = store.slots().find((item) => item.id === state.selectedSlot);
    const player = slot ? store.playerById(state.lineup[slot.id]) : null;
    if (!player) {
      els.dossier.innerHTML = `
        <p class="eyebrow">${slot ? "当前空位" : "怎么排兵布阵"}</p>
        <h2>${slot ? esc(ROLE_LABEL[slot.role]) : "选择球员"}</h2>
        <p class="empty-copy">${slot ? "这个位置还空着。点「选球员」挑一名球员，或把替补拖到这个点上。" : "先在球场上点一个位置，再点「选球员」挑选五大联赛的球员。"}</p>
        <div class="dossier-actions">
          <button type="button" class="btn btn-lime" id="openPickerSide">选球员</button>
        </div>`;
      return;
    }
    const league = LEAGUES.find((item) => item.id === player.league);
    els.dossier.innerHTML = `
      <div class="dossier-top">
        <div>
          <p class="eyebrow">${esc(league?.name || "")} · ${esc(player.team)}</p>
          <h2>${esc(player.name)}</h2>
          <span class="role-tag">${player.number ? `${esc(player.number)} · ` : ""}${esc(ROLE_LABEL[player.role])} · ${esc(nationName(player.nation))}${player.age ? ` · ${player.age} 岁` : ""}</span>
        </div>
        ${player.photo ? `<img class="portrait" src="${esc(player.photo)}" alt=""${player.badge ? ` data-fallback="${esc(player.badge)}"` : ""} />` : (player.badge ? `<img class="dossier-badge" src="${esc(player.badge)}" alt="" />` : "")}
      </div>
      <div class="dossier-actions">
        <button type="button" class="btn btn-ghost" id="benchPlayer">换下</button>
        <button type="button" class="btn btn-danger" id="dropPlayer" data-player="${player.id}">移除</button>
      </div>`;
  }

  function renderLibrary() {
    els.leagueFilters.innerHTML = LEAGUES.map((league) => `
      <button type="button" class="filter-btn ${state.league === league.id ? "is-active" : ""}" data-league="${league.id}">${league.name}</button>
    `).join("");
    const players = state.catalogPlayers || [];
    const owned = new Set(state.players.map((player) => player.id));
    els.library.innerHTML = players.map((player) => `
      <button type="button" class="lib-card ${owned.has(player.id) ? "is-in" : ""}" data-add="${player.id}">
        <span class="lib-badge">${faceHtml(player)}</span>
        <span class="who">
          <b>${esc(player.name)}</b>
          <small><span class="club-name">${esc(player.team)}</span> · ${esc(ROLE_LABEL[player.role])} · ${esc(nationName(player.nation))}${player.age ? ` · ${player.age}岁` : ""}</small>
        </span>
        <span class="rate">${owned.has(player.id) ? "已入选" : (player.number ? `#${esc(player.number)}` : "入选")}</span>
      </button>
    `).join("");
  }

  function renderTactics() {
    els.tactics.innerHTML = Object.values(FORMATIONS).map((formation) => `
      <article class="tactic-card ${formation.name === state.formation ? "is-active" : ""}">
        <div class="mini-pitch" aria-hidden="true">
          ${formation.slots.map((slot) => `<span class="dot" style="left:${slot.x}%;top:${slot.y}%"></span>`).join("")}
        </div>
        <h3>${formation.name}</h3>
        <p>${formation.blurb}</p>
        <div class="tactic-actions">
          <span class="meta">${formation.name === state.formation ? "当前阵型" : "换阵后保留已选球员"}</span>
          <button type="button" class="btn ${formation.name === state.formation ? "btn-lime" : "btn-ghost"}" data-formation="${formation.name}" data-go-pitch="1">使用</button>
        </div>
      </article>
    `).join("");
  }

  function renderPicker() {
    const open = Boolean(state.pickerOpen);
    els.picker.classList.toggle("is-open", open);
    els.openPicker.textContent = open ? "收起" : "选球员";
    els.openPicker.setAttribute("aria-expanded", String(open));
    if (open && state.lastPicked) {
      els.pickConfirm.hidden = false;
      els.pickConfirmName.textContent = `${state.lastPicked} 已放入阵容`;
    } else {
      els.pickConfirm.hidden = true;
    }
  }

  function render() {
    renderFormationBar();
    renderPitch();
    renderBench();
    renderDossier();
    renderLibrary();
    renderPicker();
    renderTactics();
  }

  function openPicker() {
    state.view = "pitch";
    state.pickerOpen = true;
    hooks.renderAll();
    document.querySelector("#view-pitch").scrollTop = 0;
  }

  function closePicker() {
    state.pickerOpen = false;
    state.lastPicked = "";
    hooks.renderAll();
  }

  function setFormation(name) {
    if (!FORMATIONS[name] || name === state.formation) return;
    const previous = store.slots().map((slot) => state.lineup[slot.id]).filter(Boolean);
    const gk = state.lineup.gk;
    const next = {};
    if (gk) next.gk = gk;
    let index = 0;
    FORMATIONS[name].slots.forEach((slot) => {
      if (slot.id === "gk") return;
      while (previous[index] === gk) index += 1;
      if (previous[index]) next[slot.id] = previous[index];
      index += 1;
    });
    state.formation = name;
    state.lineup = next;
    if (!store.slots().some((slot) => slot.id === state.selectedSlot)) state.selectedSlot = null;
  }

  function assign(playerId, slotId) {
    const player = store.playerById(playerId);
    const slot = store.slots().find((item) => item.id === slotId);
    if (!player || !slot) return;
    if (!state.players.some((item) => item.id === player.id)) state.players.push({ ...player });
    let fromSlot = null;
    Object.entries(state.lineup).forEach(([key, value]) => {
      if (value === playerId) fromSlot = key;
    });
    const displaced = state.lineup[slotId];
    if (fromSlot) delete state.lineup[fromSlot];
    state.lineup[slotId] = playerId;
    if (displaced && displaced !== playerId && fromSlot) state.lineup[fromSlot] = displaced;
    state.selectedSlot = slotId;
  }

  function chooseSlot(player) {
    const selected = store.slots().find((slot) => slot.id === state.selectedSlot);
    if (selected && !state.lineup[selected.id]) return selected;
    return store.slots().find((slot) => !state.lineup[slot.id] && groupOf(slot.role) === groupOf(player.role)) || null;
  }

  function addPlayer(player) {
    if (!state.players.some((item) => item.id === player.id)) state.players.push({ ...player });
    if (!store.lineupIds().has(player.id)) {
      const slot = chooseSlot(player);
      if (slot) {
        state.lineup[slot.id] = player.id;
        state.selectedSlot = slot.id;
      }
    }
    state.lastPicked = player.shortName || player.name;
    hooks.note(`${state.lastPicked} 已入选`);
  }

  function removePlayer(id) {
    state.players = state.players.filter((player) => player.id !== id);
    Object.keys(state.lineup).forEach((slotId) => {
      if (state.lineup[slotId] === id) delete state.lineup[slotId];
    });
  }

  function setStatus(message, isError) {
    els.libStatus.textContent = message;
    els.libStatus.classList.toggle("is-error", Boolean(isError));
  }

  async function loadTeams() {
    const data = await api(`/api/teams?league=${encodeURIComponent(state.league)}`);
    state.teams = data.teams;
    const current = data.teams.some((team) => team.id === state.teamId) ? state.teamId : "";
    state.teamId = current;
    els.teamSelect.innerHTML = `<option value="">选择球队</option>${data.teams.map((team) => `
      <option value="${esc(team.id)}" ${team.id === state.teamId ? "selected" : ""}>${esc(team.name)}</option>
    `).join("")}`;
  }

  async function loadRoster() {
    if ((els.search.value || "").trim().length >= 2) {
      runSearch();
      return;
    }
    if (!state.teamId) {
      state.catalogPlayers = [];
      setStatus("选一支球队，或搜索球员姓名。");
      renderLibrary();
      return;
    }
    const token = ++requestToken;
    setStatus("正在读取大名单…");
    els.library.innerHTML = "";
    try {
      const data = await api(`/api/roster?league=${encodeURIComponent(state.league)}&team=${encodeURIComponent(state.teamId)}`);
      if (token !== requestToken) return;
      store.remember(data.players);
      state.catalogPlayers = data.players;
      const team = (state.teams || []).find((item) => item.id === state.teamId);
      setStatus(data.players.length ? `${team?.name || "球队"} · ${data.players.length} 人，点一下加入阵容` : "这支球队暂时没有名单");
      renderLibrary();
    } catch (error) {
      if (token !== requestToken) return;
      state.catalogPlayers = [];
      setStatus(error.message, true);
      renderLibrary();
    }
  }

  async function runSearch() {
    const q = els.search.value.trim();
    if (q.length < 2) {
      loadRoster();
      return;
    }
    const token = ++requestToken;
    setStatus(`正在搜索“${q}”…`);
    els.library.innerHTML = "";
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(q)}`);
      if (token !== requestToken) return;
      store.remember(data.players);
      state.catalogPlayers = data.players;
      setStatus(data.players.length ? `找到 ${data.players.length} 名五大联赛球员` : "五大联赛里没有匹配的球员");
      renderLibrary();
    } catch (error) {
      if (token !== requestToken) return;
      state.catalogPlayers = [];
      setStatus(error.message, true);
      renderLibrary();
    }
  }

  document.body.addEventListener("click", (event) => {
    if (event.target.closest("#openPicker") || event.target.closest("#openPickerSide")) {
      if (state.pickerOpen && event.target.closest("#openPicker")) closePicker();
      else openPicker();
      return;
    }
    if (event.target.closest("#closePicker")) {
      closePicker();
      return;
    }
    if (event.target.closest("#keepPicking")) {
      state.lastPicked = "";
      renderPicker();
      return;
    }
    const league = event.target.closest("[data-league]");
    if (league) {
      state.league = league.dataset.league;
      state.teamId = "";
      els.search.value = "";
      renderLibrary();
      loadTeams().then(loadRoster).catch((error) => setStatus(error.message, true));
      store.persist();
      return;
    }
    const formation = event.target.closest("[data-formation]");
    if (formation) {
      setFormation(formation.dataset.formation);
      if (formation.dataset.goPitch) state.view = "pitch";
      hooks.renderAll();
      store.persist();
      return;
    }
    const slot = event.target.closest("[data-slot]");
    if (slot && event.target.closest("#pitch")) {
      state.selectedSlot = slot.dataset.slot;
      renderPitch();
      renderDossier();
      store.persist();
      return;
    }
    const benchCard = event.target.closest(".bench-card");
    if (benchCard) {
      const open = state.selectedSlot && !state.lineup[state.selectedSlot]
        ? state.selectedSlot
        : store.slots().find((item) => !state.lineup[item.id])?.id;
      if (open) assign(benchCard.dataset.player, open);
      hooks.renderAll();
      store.persist();
      return;
    }
    const add = event.target.closest("[data-add]");
    if (add) {
      const player = catalog.get(add.dataset.add);
      if (player) addPlayer(player);
      hooks.renderAll();
      store.persist();
      return;
    }
    if (event.target.closest("#savePitch")) {
      const button = event.target.closest("#savePitch");
      button.disabled = true;
      savePitchImage(els.pitch, state.club).then((result) => {
        if (result === "picker") hooks.note("阵容图片已保存");
        if (result === "download") hooks.note("浏览器不能选择位置，图片已下载到默认文件夹");
      }).catch((error) => {
        hooks.note(error.message || "保存图片失败");
      }).finally(() => {
        button.disabled = false;
      });
      return;
    }
    if (event.target.closest("#clearPitch")) {
      state.lineup = {};
      hooks.renderAll();
      store.persist();
      return;
    }
    if (event.target.closest("#benchPlayer")) {
      delete state.lineup[state.selectedSlot];
      hooks.renderAll();
      store.persist();
      return;
    }
    const drop = event.target.closest("#dropPlayer");
    if (drop) {
      removePlayer(drop.dataset.player);
      hooks.renderAll();
      store.persist();
    }
  });

  document.body.addEventListener("dragstart", (event) => {
    const source = event.target.closest("#pitch [data-player], #bench [data-player]");
    if (!source) return;
    event.dataTransfer.setData("text/plain", source.dataset.player);
    event.dataTransfer.effectAllowed = "move";
  });

  document.body.addEventListener("dragover", (event) => {
    const slot = event.target.closest("#pitch [data-slot]");
    if (!slot) return;
    event.preventDefault();
    slot.classList.add("is-over");
  });

  document.body.addEventListener("dragleave", (event) => {
    const slot = event.target.closest("#pitch [data-slot]");
    if (slot) slot.classList.remove("is-over");
  });

  document.body.addEventListener("drop", (event) => {
    const slot = event.target.closest("#pitch [data-slot]");
    if (!slot) return;
    event.preventDefault();
    assign(event.dataTransfer.getData("text/plain"), slot.dataset.slot);
    hooks.renderAll();
    store.persist();
  });

  els.teamSelect.addEventListener("change", () => {
    state.teamId = els.teamSelect.value;
    els.search.value = "";
    store.persist();
    loadRoster();
  });

  els.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 350);
  });

  document.body.addEventListener("error", (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.fallback) return;
    const next = img.dataset.fallback;
    img.classList.remove("photo");
    delete img.dataset.fallback;
    if (next) img.src = next;
    else img.remove();
  }, true);

  async function fillSavedPhotos() {
    const targets = state.players.filter((player) => player.id && player.name).slice(0, 40);
    if (!targets.length) return;
    try {
      const data = await api("/api/photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ players: targets.map((player) => ({ id: player.id, name: player.name })) }),
      });
      const updates = data.players.flatMap((player) => {
        const owned = state.players.find((item) => item.id === player.id);
        if (!owned || !player.photo) return [];
        if (player.local || !owned.photo) return [{ ...owned, photo: player.photo }];
        return [];
      });
      if (!updates.length) return;
      store.remember(updates);
      hooks.renderAll();
    } catch {
      /* portraits are optional */
    }
  }

  function boot() {
    loadTeams()
      .then(loadRoster)
      .then(fillSavedPhotos)
      .catch((error) => setStatus(error.message, true));
  }

  return { render, boot };
}
