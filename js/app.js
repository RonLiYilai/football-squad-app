// 站点说明见 docs/SITE.md。加模块时同步改那份文档。
import { createStore } from "./store.js";
import { initLineup } from "./lineup.js";
import { initAuction } from "./auction.js";

const store = createStore();
const { state } = store;

const els = {
  clubName: document.querySelector("#clubName"),
  clubTitle: document.querySelector("#clubTitle"),
  xiRating: document.querySelector("#xiRating"),
  xiMeta: document.querySelector("#xiMeta"),
  saveDot: document.querySelector("#saveDot"),
  saveText: document.querySelector("#saveText"),
  pitchChrome: document.querySelector(".top-actions"),
  ratingPill: document.querySelector(".rating-pill"),
};

const hooks = {
  renderAll() {},
  note(text) {
    els.saveText.textContent = text;
  },
};

store.onPersist(() => {
  els.saveDot.classList.add("is-flash");
  if (!els.saveText.textContent.includes("已入选")) els.saveText.textContent = "已保存";
  clearTimeout(store.onPersist.timer);
  store.onPersist.timer = setTimeout(() => {
    els.saveDot.classList.remove("is-flash");
    els.saveText.textContent = "阵容保存在这台电脑";
  }, 900);
});

const lineup = initLineup(store, hooks);
const auction = initAuction();

function renderShell() {
  document.body.dataset.view = state.view;
  document.querySelectorAll(".nav-btn").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.nav === state.view);
  });
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("is-active", view.id === `view-${state.view}`);
  });
  const pitchTools = state.view === "pitch" || state.view === "tactics";
  els.pitchChrome.hidden = !pitchTools;
  els.ratingPill.hidden = !pitchTools;
  document.querySelector("#savePitch").hidden = state.view !== "pitch";
  els.clubTitle.textContent = state.club || "我的阵容";
  const count = store.slots().filter((slot) => state.lineup[slot.id]).length;
  els.xiRating.textContent = `${count}/11`;
  els.xiMeta.textContent = state.formation;
}

function render() {
  renderShell();
  lineup.render();
  if (state.view === "auction") auction.render();
}

hooks.renderAll = render;

document.body.addEventListener("click", (event) => {
  const nav = event.target.closest("[data-nav]");
  if (!nav) return;
  state.view = nav.dataset.nav;
  render();
  store.persist();
});

els.clubName.value = state.club;
els.clubName.addEventListener("input", () => {
  state.club = els.clubName.value.trim() || "我的阵容";
  els.clubTitle.textContent = state.club;
  store.persist();
});

render();
lineup.boot();
store.persist();
