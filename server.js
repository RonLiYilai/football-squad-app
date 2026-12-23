const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || "127.0.0.1";
const root = __dirname;
const cacheFile = path.join(root, "data", "cache.json");
const TTL = 60 * 60 * 1000;
const LEAGUES = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1"];
const BIG_CLUB_PATTERNS = [
  /real madrid/i,
  /barcelona/i,
  /atl[eé]tico madrid/i,
  /manchester city/i,
  /manchester united/i,
  /liverpool/i,
  /arsenal/i,
  /chelsea/i,
  /tottenham/i,
  /bayern/i,
  /dortmund/i,
  /juventus/i,
  /internazionale|\binter\b/i,
  /\bmilan\b/i,
  /napoli/i,
  /paris saint-germain/i,
];

function isBigClub(name) {
  return BIG_CLUB_PATTERNS.some((pattern) => pattern.test(name));
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

const memory = new Map();
const inflight = new Map();
let saveTimer = null;

function loadDisk() {
  try {
    const saved = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    Object.entries(saved.entries || {}).forEach(([key, entry]) => {
      if (entry && Date.now() - entry.at < TTL) memory.set(key, entry);
    });
  } catch {
    /* first run has no cache */
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const entries = {};
    memory.forEach((entry, key) => {
      if (key === "teams" || key.startsWith("roster:") || key.startsWith("photo:")) entries[key] = entry;
    });
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify({ entries }));
  }, 400);
}

function allowedImageUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname;
  if (host === "upload.wikimedia.org" || host === "thumb.wikimedia.org" || host.endsWith(".espncdn.com")) return url;
  return null;
}

function fetchBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        Accept: "image/*,*/*",
        "User-Agent": "football-squad-app/1.0 (personal local squad builder)",
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects >= 4) {
          reject(new Error("图片跳转过多"));
          return;
        }
        const next = new URL(res.headers.location, url);
        if (!allowedImageUrl(next.href)) {
          reject(new Error("图片地址不允许"));
          return;
        }
        resolve(fetchBuffer(next.href, redirects + 1));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > 8000000) {
          req.destroy();
          reject(new Error("图片太大"));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => {
        if (res.statusCode !== 200) {
          reject(new Error(`图片返回 ${res.statusCode}`));
          return;
        }
        const type = String(res.headers["content-type"] || "application/octet-stream").split(";")[0];
        resolve({ type, body: Buffer.concat(chunks) });
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("图片超时")));
    req.on("error", reject);
  });
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "football-squad-app/1.0 (personal local squad builder)",
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(fetchJson(res.headers.location));
        return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        if (res.statusCode !== 200) {
          reject(new Error(`上游返回 ${res.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("上游超时")));
    req.on("error", reject);
  });
}

function remember(key, loader) {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.value);
  if (inflight.has(key)) return inflight.get(key);
  const pending = Promise.resolve()
    .then(loader)
    .then((value) => {
      memory.set(key, { at: Date.now(), value });
      inflight.delete(key);
      scheduleSave();
      return value;
    })
    .catch((error) => {
      inflight.delete(key);
      throw error;
    });
  inflight.set(key, pending);
  return pending;
}

function roleFromPosition(position) {
  const abbr = String(position?.abbreviation || "").toUpperCase();
  const name = String(position?.name || "").toUpperCase();
  if (abbr === "G" || abbr === "GK" || name.includes("GOAL")) return "GK";
  if (abbr === "D" || name.includes("DEF") || name.includes("BACK")) return "CB";
  if (abbr === "F" || name.includes("FOR") || name.includes("WING") || name.includes("STRIK")) return "ST";
  return "CM";
}

function normalizePlayer(raw, team) {
  const jersey = String(raw.jersey || raw.displayJersey || "").replace(/\D/g, "");
  return {
    id: String(raw.id),
    name: raw.displayName || raw.fullName,
    shortName: raw.shortName || raw.displayName,
    number: jersey,
    role: roleFromPosition(raw.position),
    age: raw.age || null,
    nation: raw.citizenship || "",
    team: team.name,
    teamId: team.id,
    league: team.league,
    badge: team.badge || "",
    flag: raw.flag?.href || "",
  };
}

async function loadTeams() {
  return remember("teams", async () => {
    const lists = await Promise.all(LEAGUES.map(async (league) => {
      const payload = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams`);
      const teams = payload.sports?.[0]?.leagues?.[0]?.teams || [];
      return teams.map((entry) => {
        const team = entry.team || entry;
        const logo = (team.logos || []).find((item) => item.rel?.includes("default")) || team.logos?.[0];
        return {
          id: String(team.id),
          name: team.displayName,
          shortName: team.shortDisplayName || team.abbreviation || team.displayName,
          league,
          badge: logo?.href || "",
        };
      });
    }));
    return lists.flat().sort((a, b) => a.name.localeCompare(b.name));
  });
}

async function teamIndex() {
  const teams = await loadTeams();
  return new Map(teams.map((team) => [team.id, team]));
}

function isFootballPortrait(title, page) {
  const description = page?.terms?.description?.[0] || "";
  if (/american football|disambiguation/i.test(description)) return false;
  if (/football|soccer/i.test(description)) return true;
  return /\(footballer\)|\(association football\)/i.test(`${title} ${page?.title || ""}`);
}

async function wikiLookup(titles) {
  const found = new Map();
  for (let index = 0; index < titles.length; index += 40) {
    const chunk = titles.slice(index, index + 40);
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages|pageterms&piprop=thumbnail&pithumbsize=320&pilimit=50&wbptterms=description&titles=${encodeURIComponent(chunk.join("|"))}`;
    const payload = await fetchJson(url);
    const query = payload.query || {};
    const byTitle = new Map();
    Object.values(query.pages || {}).forEach((page) => {
      if (!page.missing) byTitle.set(page.title, page);
    });
    const alias = new Map();
    (query.normalized || []).forEach((item) => alias.set(item.from, item.to));
    (query.redirects || []).forEach((item) => alias.set(item.from, item.to));
    chunk.forEach((title) => {
      let current = title;
      const seen = new Set();
      let page = null;
      while (current && !seen.has(current)) {
        if (byTitle.has(current)) {
          page = byTitle.get(current);
          break;
        }
        seen.add(current);
        current = alias.get(current);
      }
      if (page?.thumbnail?.source && isFootballPortrait(title, page)) found.set(title, page.thumbnail.source);
    });
  }
  return found;
}

const playerPhotoDir = path.join(root, "pictures", "players");
const photoExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);

function photoKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function localPhotoIndex() {
  let files = [];
  try {
    files = fs.readdirSync(playerPhotoDir);
  } catch {
    return new Map();
  }
  const index = new Map();
  files.forEach((file) => {
    const ext = path.extname(file).toLowerCase();
    if (!photoExtensions.has(ext)) return;
    const base = path.basename(file, ext);
    const stamp = Math.floor(fs.statSync(path.join(playerPhotoDir, file)).mtimeMs);
    const url = `/pictures/players/${encodeURIComponent(file)}?v=${stamp}`;
    if (/^\d+$/.test(base)) index.set(`id:${base}`, url);
    const key = photoKey(base);
    if (key) index.set(key, url);
  });
  return index;
}

function localPhotoFor(player, index) {
  if (!index.size) return "";
  const surname = String(player.name || "").trim().split(/\s+/).pop();
  return index.get(`id:${player.id}`)
    || index.get(photoKey(player.name))
    || index.get(photoKey(player.shortName))
    || index.get(photoKey(surname))
    || "";
}

async function attachPhotos(players) {
  const local = localPhotoIndex();
  const pending = [];
  players.forEach((player) => {
    const own = localPhotoFor(player, local);
    if (own) {
      player.photo = own;
      player.localPhoto = true;
      return;
    }
    player.localPhoto = false;
    const hit = memory.get(`photo:${player.id}`);
    if (hit && Date.now() - hit.at < TTL) player.photo = hit.value || "";
    else pending.push(player);
  });
  if (!pending.length) return players;
  const names = [...new Set(pending.map((player) => player.name).filter(Boolean))];
  try {
    const images = await wikiLookup(names);
    const missed = names.filter((name) => !images.has(name));
    if (missed.length) {
      const retry = await wikiLookup(missed.map((name) => `${name} (footballer)`));
      missed.forEach((name) => {
        const url = retry.get(`${name} (footballer)`);
        if (url) images.set(name, url);
      });
    }
    pending.forEach((player) => {
      const url = images.get(player.name) || "";
      memory.set(`photo:${player.id}`, { at: Date.now(), value: url || null });
      player.photo = url;
    });
    scheduleSave();
  } catch {
    /* keep the squad usable when portraits are unavailable */
  }
  return players;
}

async function fetchRoster(team) {
  return remember(`roster:${team.league}:${team.id}`, async () => {
    const payload = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/soccer/${team.league}/teams/${team.id}/roster`);
    const athletes = Array.isArray(payload.athletes) ? payload.athletes : [];
    const people = athletes.flatMap((entry) => (Array.isArray(entry.items) ? entry.items : [entry]));
    return people
      .filter((player) => player.id && player.displayName)
      .map((player) => normalizePlayer(player, team));
  });
}

async function loadRoster(league, teamId) {
  const teams = await teamIndex();
  const team = teams.get(String(teamId));
  if (!team || team.league !== league) {
    const error = new Error("没有这支球队");
    error.status = 404;
    throw error;
  }
  const players = await fetchRoster(team);
  return attachPhotos(players);
}

async function loadAuctionPool() {
  return remember("auction-pool", async () => {
    const teams = (await loadTeams()).filter((team) => isBigClub(team.name));
    const lists = await Promise.all(teams.map(async (team) => {
      try {
        return await fetchRoster(team);
      } catch {
        return [];
      }
    }));
    return {
      clubs: teams.map((team) => team.name),
      players: lists.flat(),
    };
  });
}

async function loadAthlete(id) {
  return remember(`athlete:${id}`, async () => {
    const payload = await fetchJson(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes/${id}`);
    return payload.athlete || payload;
  });
}

async function searchPlayers(query) {
  const teams = await teamIndex();
  const payload = await fetchJson(`https://site.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(query)}&limit=12&type=player`);
  const items = (payload.items || []).filter((item) => item.sport === "soccer").slice(0, 8);
  const found = [];
  const seen = new Set();
  await Promise.all(items.map(async (item) => {
    try {
      const athlete = await loadAthlete(item.id);
      const team = teams.get(String(athlete.team?.id || ""));
      if (!team || seen.has(String(athlete.id))) return;
      seen.add(String(athlete.id));
      found.push(normalizePlayer(athlete, team));
    } catch {
      /* skip players the feed cannot resolve */
    }
  }));
  return attachPhotos(found.sort((a, b) => a.name.localeCompare(b.name)));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100000) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function sendFile(res, file) {
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "Content-Type": types[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
}

loadDisk();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  try {
    if (req.method === "POST" && url.pathname === "/api/photos") {
      const body = await readBody(req);
      const players = (Array.isArray(body.players) ? body.players : [])
        .filter((player) => player && player.id && player.name)
        .slice(0, 40)
        .map((player) => ({ id: String(player.id), name: String(player.name).slice(0, 80) }));
      await attachPhotos(players);
      sendJson(res, 200, { players: players.map((player) => ({ id: player.id, photo: player.photo || "", local: Boolean(player.localPhoto) })) });
      return;
    }
    if (url.pathname === "/api/image") {
      const target = allowedImageUrl(url.searchParams.get("url") || "");
      if (!target) {
        sendJson(res, 400, { error: "不能读取这张图片" });
        return;
      }
      const file = await fetchBuffer(target.href);
      res.writeHead(200, { "Content-Type": file.type, "Cache-Control": "no-cache" });
      res.end(file.body);
      return;
    }
    if (url.pathname === "/api/teams") {
      const league = url.searchParams.get("league");
      if (!LEAGUES.includes(league)) {
        sendJson(res, 400, { error: "未知联赛" });
        return;
      }
      const teams = (await loadTeams()).filter((team) => team.league === league);
      sendJson(res, 200, { teams });
      return;
    }
    if (url.pathname === "/api/roster") {
      const league = url.searchParams.get("league");
      const team = url.searchParams.get("team");
      if (!LEAGUES.includes(league) || !team) {
        sendJson(res, 400, { error: "需要联赛和球队" });
        return;
      }
      const players = await loadRoster(league, team);
      sendJson(res, 200, { players });
      return;
    }
    if (url.pathname === "/api/auction-pool") {
      const pool = await loadAuctionPool();
      sendJson(res, 200, pool);
      return;
    }
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") || "").trim();
      if (q.length < 2) {
        sendJson(res, 400, { error: "至少输入两个字符" });
        return;
      }
      const players = await searchPlayers(q);
      sendJson(res, 200, { players });
      return;
    }
  } catch (error) {
    sendJson(res, error.status || 502, { error: "球员数据暂时取不到，请稍后再试" });
    return;
  }

  const relative = decodeURIComponent(url.pathname === "/" ? "index.html" : url.pathname.replace(/^[/\\]+/, ""));
  if (relative.startsWith("data/") || relative.startsWith("data\\")) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  const file = path.resolve(root, relative);
  if (!file.startsWith(root)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  sendFile(res, file);
});

server.listen(port, host, () => {
  console.log(`Squad board at http://${host}:${port}`);
});
