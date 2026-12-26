// Global keyboard shortcuts. Pure function so keys.check.js can test it.
function keyAction(input) {
  if (!input || input.type !== 'keyDown') return null;
  if (input.key === 'F11') return 'fullscreen';
  if (input.control && input.shift && String(input.key).toLowerCase() === 'h') return 'autohide';
  if (input.control && input.shift && String(input.key).toLowerCase() === 'b') return 'still';
  if (input.key === 'Escape') return 'escape';
  return null;
}

module.exports = { keyAction };
