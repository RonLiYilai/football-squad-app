import { DEFAULT_STATE, FORMATIONS } from "./data.js";

const STORAGE_KEY = "squad-board-v2";

export function createStore() {
  const catalog = new Map();
  const listeners = new Set();
  const state = loadState();

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Array.isArray(saved.players) || !FORMATIONS[saved.formation]) return cloneDefault();
      const next = {
        ...cloneDefault(),
        ...saved,
        lineup: saved.lineup || {},
        players: saved.players.map((player) => (
          player.photo && !String(player.photo).startsWith("/pictures/players/")
            ? { ...player, photo: "" }
            : player
        )),
      };
      if (next.view === "squad") next.view = "pitch";
      next.pickerOpen = false;
      next.lastPicked = "";
      return next;
    } catch {
      return cloneDefault();
    }
  }

  function cloneDefault() {
    return { ...DEFAULT_STATE, lineup: {}, players: [] };
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      club: state.club,
      formation: state.formation,
      lineup: state.lineup,
      players: state.players,
      selectedSlot: state.selectedSlot,
      view: state.view,
      league: state.league,
      teamId: state.teamId,
    }));
    listeners.forEach((fn) => fn());
  }

  function playerById(id) {
    return state.players.find((player) => player.id === id) || catalog.get(id) || null;
  }

  function lineupIds() {
    return new Set(Object.values(state.lineup).filter(Boolean));
  }

  function remember(players) {
    let changed = false;
    players.forEach((player) => {
      catalog.set(player.id, player);
      const owned = state.players.find((item) => item.id === player.id);
      if (owned && owned.photo !== (player.photo || "")) {
        owned.photo = player.photo || "";
        changed = true;
      }
    });
    if (changed) persist();
  }

  function slots() {
    return FORMATIONS[state.formation].slots;
  }

  return {
    state,
    catalog,
    persist,
    playerById,
    lineupIds,
    remember,
    slots,
    onPersist(fn) { listeners.add(fn); },
  };
}
