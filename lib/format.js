// Utilidades de formato y parseo

// Convierte strings de hashrate del pool ("1.18T", "523G", "0") a H/s (número)
function parseHashrateString(s) {
  if (s === null || s === undefined) return 0;
  if (typeof s === "number") return s;
  const m = String(s).trim().match(/^([\d.]+)\s*([PTGMK]?)/i);
  if (!m) return 0;
  const value = parseFloat(m[1]);
  const mult = {
    P: 1e15,
    T: 1e12,
    G: 1e9,
    M: 1e6,
    K: 1e3,
    "": 1,
  }[m[2].toUpperCase()];
  return value * mult;
}

// Formatea H/s a una cadena legible (TH/s, GH/s...)
function fmtHashrate(hps) {
  if (!hps || hps <= 0) return "0 H/s";
  const units = ["H/s", "KH/s", "MH/s", "GH/s", "TH/s", "PH/s"];
  let i = 0;
  let v = hps;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v.toFixed(2)} ${units[i]}`;
}

// Formatea un número de dificultad grande (3.2T, 450G, 1.1P)
function fmtDiff(d) {
  if (!d || d <= 0) return "0";
  const units = ["", "K", "M", "G", "T", "P", "E"];
  let i = 0;
  let v = Number(d);
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v.toFixed(2)}${units[i]}`;
}

// Segundos de uptime a "2d 5h 13m"
function fmtUptime(seconds) {
  if (!seconds || seconds <= 0) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  parts.push(`${m}m`);
  return parts.join(" ");
}

// Emoji según temperatura
function tempEmoji(temp, warn, critical) {
  if (temp >= critical) return "🔥";
  if (temp >= warn) return "🟡";
  return "🟢";
}

// Minutos desde un timestamp unix
function minutesSince(unixSeconds) {
  if (!unixSeconds) return Infinity;
  return (Date.now() / 1000 - unixSeconds) / 60;
}

module.exports = {
  parseHashrateString,
  fmtHashrate,
  fmtDiff,
  fmtUptime,
  tempEmoji,
  minutesSince,
};
