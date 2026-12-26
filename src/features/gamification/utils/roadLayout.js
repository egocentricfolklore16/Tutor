// Where the stops of the level road go. Plain arithmetic, so nothing has to be measured on the page.

const ROW_HEIGHT = 148;
const TOP = 58;
const SWAY = 12;

/** Lays out `count` stops in rows that run left to right, then right to left, like a road down a hill. */
export function layoutRoad(count, width) {
  const columns = Math.min(count, width < 480 ? 3 : width < 760 ? 4 : 5);
  const cell = width / columns;
  const points = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const step = index % columns;
    const column = row % 2 ? columns - 1 - step : step;
    return { x: (column + 0.5) * cell, y: TOP + row * ROW_HEIGHT + (step % 2 ? SWAY : 0), row };
  });
  return { points, cell, height: Math.ceil(count / columns) * ROW_HEIGHT + 8 };
}

/** A smooth road through the stops. Between rows it bends around the outside edge. */
export function roadPath(points, cell) {
  if (points.length < 2) return "";
  return points.slice(1).reduce((path, point, index) => {
    const from = points[index];
    if (from.row === point.row) {
      const middle = (from.x + point.x) / 2;
      return `${path} C ${middle} ${from.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
    }
    const bend = point.x + (from.row % 2 ? -1 : 1) * cell * 0.58;
    return `${path} C ${bend} ${from.y}, ${bend} ${point.y}, ${point.x} ${point.y}`;
  }, `M ${points[0].x} ${points[0].y}`);
}
