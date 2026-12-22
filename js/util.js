import { NATION_ZH } from "./data.js";

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function nationName(nation) {
  return NATION_ZH[nation] || nation || "未知国籍";
}

export function tokenName(player) {
  const name = String(player.name || player.shortName || "").trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || "";
  const particles = new Set(["van", "de", "da", "di", "del", "dos", "von", "st", "st.", "der", "den", "le", "la"]);
  let index = parts.length - 1;
  while (index > 0 && particles.has(parts[index - 1].toLowerCase().replace(/\./g, ""))) index -= 1;
  return parts.slice(index).join(" ");
}

export function faceHtml(player) {
  if (player.photo) {
    const fallback = player.badge ? ` data-fallback="${esc(player.badge)}"` : "";
    return `<img class="photo" src="${esc(player.photo)}" alt=""${fallback} />`;
  }
  if (player.badge) return `<img src="${esc(player.badge)}" alt="" />`;
  return "";
}
