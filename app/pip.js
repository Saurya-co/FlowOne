// The main process moves the icon window and decides click vs drag; it sees
// the real screen position while the window keeps up with the cursor.
let down = false;
addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  down = true;
  pw.iconDragStart();
});
const end = () => {
  if (!down) return;
  down = false;
  pw.iconDragEnd();
};
addEventListener('mouseup', end);
addEventListener('blur', end);
