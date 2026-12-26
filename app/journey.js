// Journey: the sky. One star for each finished focus session, saved to
// journey.json. A star's place comes from its index, so the sky stays the
// same on every open and needs no random numbers. Pure logic, no Electron.
const fs = require('node:fs');
const { saveJson, dayKey } = require('./statefile');

const dayNumber = (key) => Math.floor(Date.parse(key + 'T00:00:00Z') / 86400000);

// Stages move the sky palette from indigo dusk to teal night to amber dawn.
const STAGES = [0, 20, 80];
// Milestones become memories in the sky; the learner can add a note.
const MILESTONES = [
  { n: 1, title: 'First light', line: 'Your first star is in the sky.' },
  { n: 10, title: 'Ten stars', line: 'A small constellation of your own.' },
  { n: 25, title: 'A steady month', line: 'Twenty-five sessions of quiet focus.' },
  { n: 50, title: 'Half a hundred', line: 'The sky starts to feel like yours.' },
  { n: 100, title: 'One hundred', line: 'A hundred stars. Look how far you came.' },
  { n: 200, title: 'Two hundred', line: 'The night is brighter now.' },
  { n: 365, title: 'One year', line: 'A full year of showing up.' },
];
const stageOf = (total) => STAGES.reduce((k, s, i) => (total >= s ? i : k), 0);
const milestoneOf = (n) => MILESTONES.find((m) => m.n === n) || null;

// Small integer hash, so each star gets a fixed point in the sky.
function hash(n) {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function createJourney({ stateFile, now = () => Date.now() }) {
  let showDay = false;
  let stars = [];
  let memories = [];
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    showDay = !!saved.showDay;
    if (Array.isArray(saved.stars)) {
      stars = saved.stars
        .filter((x) => x && Number.isFinite(Number(x.t)))
        .map((x) => ({ t: Number(x.t), m: Number(x.m) || 25 }));
    }
    syncMemories(saved.memories); // also fills memories for stars saved before milestones existed
  } catch {}
  const save = () => saveJson(stateFile, { showDay, stars, memories });
  let summaryCache = null; // summary() is called on every state push; rebuild only when the day changes or data changes

  // One memory for each milestone reached, kept in order. Old notes survive.
  function syncMemories(prev) {
    const notes = new Map((Array.isArray(prev) ? prev : [])
      .filter((x) => x && Number.isFinite(Number(x.n)))
      .map((x) => [Number(x.n), String(x.note || '').slice(0, 140)]));
    memories = MILESTONES.filter((m) => m.n <= stars.length)
      .map((m) => ({ n: m.n, t: stars[m.n - 1].t, note: notes.get(m.n) || '' }));
  }

  function summary() {
    const day = dayKey(now());
    if (summaryCache && summaryCache.day === day) return summaryCache.value;
    const total = stars.length;
    const days = new Set(stars.map((x) => dayKey(x.t))).size;
    const dayNo = total
      ? Math.max(1, dayNumber(dayKey(now())) - dayNumber(dayKey(stars[0].t)) + 1)
      : 0;
    const last = memories[memories.length - 1];
    const ms = last && last.n === total ? milestoneOf(last.n) : null;
    const value = {
      total, days, dayNo, showDay, stage: stageOf(total),
      milestone: ms ? { n: ms.n, title: ms.title, line: ms.line } : null,
    };
    summaryCache = { day, value };
    return value;
  }
  // Sky is 1000 x 560; keep a margin so stars never sit on the edge.
  const place = (i) => {
    const h = hash(i + 1);
    return { x: 30 + (h % 941), y: 24 + ((h >>> 10) % 513) };
  };

  return {
    addStar(min) {
      // ponytail: no cap on stars; a year is about 1000 circles in one SVG.
      stars.push({ t: now(), m: Number(min) || 25 });
      syncMemories(memories);
      summaryCache = null;
      save();
    },
    setNote(n, text) {
      const m = memories.find((x) => x.n === Number(n));
      if (!m) return false;
      const note = String(text == null ? '' : text).trim().slice(0, 140);
      if (m.note === note) return false;
      m.note = note;
      save();
      return true;
    },
    setShowDay(on) {
      showDay = !!on;
      summaryCache = null;
      save();
    },
    reset() {
      stars = [];
      memories = [];
      summaryCache = null;
      save();
    },
    exportData() {
      return { app: 'FlowOne', version: 1, showDay, stars, memories };
    },
    // Merge stars from another device. Same time and length counts as the same star.
    importData(data) {
      const list = Array.isArray(data) ? data : data && data.stars;
      if (!Array.isArray(list)) return 0;
      const seen = new Set(stars.map((x) => `${x.t}:${x.m}`));
      let added = 0;
      for (const x of list) {
        if (!x || typeof x.t !== 'number' || !Number.isFinite(x.t)) continue;
        const t = x.t;
        const m = Number(x.m) || 25;
        if (seen.has(`${t}:${m}`)) continue;
        seen.add(`${t}:${m}`);
        stars.push({ t, m });
        added += 1;
      }
      if (!added) return 0;
      stars.sort((a, b) => a.t - b.t);
      const prev = memories.map((m) => ({ n: m.n, note: m.note }));
      for (const m of (data && Array.isArray(data.memories) ? data.memories : [])) {
        const n = Number(m && m.n);
        if (!Number.isInteger(n) || n < 1) continue;
        const note = String(m.note || '').slice(0, 140);
        const cur = prev.find((x) => x.n === n);
        if (cur) { if (!cur.note) cur.note = note; } else prev.push({ n, note });
      }
      syncMemories(prev);
      summaryCache = null;
      save();
      return added;
    },
    summary,
    snapshot() {
      return {
        ...summary(),
        stars: stars.map((x, i) => ({ ...x, ...place(i) })),
        memories: memories.map((m) => ({ ...m, ...milestoneOf(m.n) })),
      };
    },
  };
}

module.exports = { createJourney };
