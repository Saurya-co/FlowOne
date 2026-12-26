// Study guard: decides what the study window may reach, counts blocked
// requests and holds the blocked-page state (see policy.js for the lists).
// Effects are passed in, so tests run without Electron or disk.
const policy = require('./policy');

function createGuard({ writeLog = () => {}, onChange = () => {} } = {}) {
  let overlay = null;
  let study = policy.STUDY; // active portal's allowed hosts

  function record(url, type, counted) {
    let host = '(bad url)';
    let clean;
    try {
      const u = new URL(url);
      host = u.hostname || '(no host)';
      // Keep scheme, host and path only: no userinfo, query or hash.
      clean = (u.protocol + '//' + u.host + u.pathname).slice(0, 200);
    } catch {
      clean = String(url).split(/[?#]/)[0].slice(0, 200);
    }
    writeLog(`${host}\t${type || '?'}\t${clean}\n`);
    // Leaving pw.live shows the calm "Not now." page.
    if (type === 'window' || type === 'navigate') overlay = host;
    // Trackers are logged but do not count as distractions stopped.
    if (counted) onChange(true);
  }

  return {
    // Sub-resources are allowed unless their host is a distraction or a tracker;
    // top-level navigation and new windows are allowed only for study hosts.
    decide(url, type) {
      const leave = type === 'navigate' || type === 'window';
      const tracker = !leave && policy.isTracker(url);
      const allow = leave ? policy.isStudy(url, study) : !policy.isDistraction(url) && !tracker;
      if (!allow) record(url, type, leave || !tracker);
      return allow;
    },
    setStudy(hosts) {
      study = hosts;
    },
    closeOverlay() {
      if (!overlay) return;
      overlay = null;
      onChange();
    },
    snapshot() {
      return { overlay };
    },
  };
}

module.exports = { createGuard };
