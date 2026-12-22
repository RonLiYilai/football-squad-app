function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片读取失败"));
    image.src = src;
  });
}

function drawableSrc(src) {
  if (!src) return "";
  if (src.startsWith("/") || src.startsWith(location.origin) || src.startsWith("data:")) return src;
  return `/api/image?url=${encodeURIComponent(src)}`;
}

function backgroundUrl(pitch) {
  const value = getComputedStyle(pitch).backgroundImage || "";
  const match = value.match(/url\(["']?([^"')]+)["']?\)/);
  return match ? match[1] : "";
}

function drawCover(ctx, image, x, y, w, h) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const dw = image.naturalWidth * scale;
  const dh = image.naturalHeight * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y, dw, dh);
}

async function drawPlayerImage(ctx, images, src, box, cover) {
  try {
    if (!images.has(src)) images.set(src, await loadImage(drawableSrc(src)));
    const image = images.get(src);
    if (cover) drawCover(ctx, image, box.x, box.y, box.w, box.h);
    else {
      const side = Math.min(box.w, box.h) * 0.52;
      drawContain(ctx, image, box.x + (box.w - side) / 2, box.y + (box.h - side) / 2, side, side);
    }
    return true;
  } catch {
    images.delete(src);
    return false;
  }
}

function drawContain(ctx, image, x, y, w, h) {
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const dw = image.naturalWidth * scale;
  const dh = image.naturalHeight * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export async function renderPitchBlob(pitch) {
  const rect = pitch.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) throw new Error("先回到阵容页再保存");
  const scale = Math.max(2, Math.min(3, 2692 / rect.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.save();
  roundRect(ctx, 0, 0, rect.width, rect.height, 18);
  ctx.clip();
  ctx.fillStyle = "#0c0d10";
  ctx.fillRect(0, 0, rect.width, rect.height);
  try {
    const bg = await loadImage(drawableSrc(backgroundUrl(pitch)));
    ctx.drawImage(bg, 0, 0, rect.width, rect.height);
  } catch {
    /* 背景图缺失时保留深色底 */
  }

  const images = new Map();
  for (const slot of pitch.querySelectorAll(".slot")) {
    const card = slot.querySelector(".pitch-card");
    if (!card) continue;
    const box = card.getBoundingClientRect();
    const x = box.left - rect.left;
    const y = box.top - rect.top;
    const empty = slot.classList.contains("empty");
    const gk = card.classList.contains("is-gk");
    ctx.save();
    roundRect(ctx, x, y, box.width, box.height, 8);
    ctx.clip();
    ctx.fillStyle = empty ? "rgba(0, 0, 0, 0.28)" : "#16161a";
    ctx.fillRect(x, y, box.width, box.height);
    const photo = card.querySelector(".pitch-photo img");
    const name = card.querySelector(".player-name");
    const nameBox = name ? name.getBoundingClientRect() : null;
    const photoBottom = nameBox ? nameBox.top - rect.top : y + box.height;
    const photoBox = { x, y, w: box.width, h: Math.max(0, photoBottom - y) };
    const drawn = photo?.src ? await drawPlayerImage(ctx, images, photo.currentSrc || photo.src, photoBox, photo.classList.contains("photo")) : false;
    if (!drawn && photo?.dataset.fallback) {
      await drawPlayerImage(ctx, images, photo.dataset.fallback, photoBox, false);
    }
    if (name && nameBox) {
      const ny = nameBox.top - rect.top;
      ctx.fillStyle = "#121214";
      ctx.fillRect(x, ny, box.width, nameBox.height);
      ctx.fillStyle = "#f7f4ea";
      ctx.font = `700 ${getComputedStyle(name).fontSize} ${getComputedStyle(name).fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(name.textContent || "", x + box.width / 2, ny + nameBox.height / 2, box.width - 8);
    }
    ctx.restore();
    ctx.save();
    roundRect(ctx, x, y, box.width, box.height, 8);
    ctx.strokeStyle = gk ? "#e7c36a" : "rgba(255, 255, 255, 0.78)";
    ctx.lineWidth = 1;
    ctx.setLineDash(empty ? [5, 4] : []);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("图片生成失败");
  return blob;
}

function fileName(club) {
  const safe = String(club || "阵容").replace(/[\\/:*?"<>|]/g, "").trim() || "阵容";
  return `${safe}.png`;
}

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function savePitchImage(pitch, club) {
  const name = fileName(club);
  let handle = null;
  if (window.showSaveFilePicker) {
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "PNG 图片", accept: { "image/png": [".png"] } }],
      });
    } catch (error) {
      if (error.name === "AbortError") return "cancel";
      handle = null;
    }
  }
  const blob = await renderPitchBlob(pitch);
  if (handle) {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "picker";
  }
  download(blob, name);
  return "download";
}
