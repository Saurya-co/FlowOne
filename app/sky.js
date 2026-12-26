// Shared helpers for the shell pages: timer text and the star builder for the sky.
const pad = (n) => String(n).padStart(2, '0');
const fmt = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
function starCircles(stars, newCls) {
  return stars.map((st, i) => {
    const r = (1.1 + Math.min(2, Math.max(0, (st.m - 25) / 65) * 1.6)).toFixed(2);
    const o = (0.55 + ((i * 7) % 10) / 22).toFixed(2);
    const cls = newCls && i === stars.length - 1 ? ` class="${newCls}"` : ' class="tw"';
    return `<circle cx="${st.x}" cy="${st.y}" r="${r}" opacity="${o}"${cls}/>`;
  }).join('');
}
