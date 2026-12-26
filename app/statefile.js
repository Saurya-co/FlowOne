// Write JSON to a temp file then rename, so a crash mid-write cannot cut the file short.
const fs = require('node:fs');

const saveJson = (file, data) => {
  try {
    fs.writeFileSync(file + '.tmp', JSON.stringify(data));
    fs.renameSync(file + '.tmp', file);
    return true;
  } catch (e) {
    console.error('save failed', file, e.message);
    return false;
  }
};

// Local YYYY-MM-DD day key, shared by the focus timer and the journey sky.
const dayKey = (ms) => {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

module.exports = { saveJson, dayKey };
