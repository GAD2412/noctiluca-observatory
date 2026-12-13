import { column, row, allowsPassage, id } from './topology.js';

const COLORS = { solar: '#eabb76', lunar: '#8fd6ee' };
const symbols = { phase: '◇', calibration: '✧', relic: '✦', exit: '⊙' };

export function createChart(canvas, world) {
  const context = canvas.getContext('2d');
  let last;
  let cssWidth = 0;
  let cssHeight = 0;

  function cellPoint(cell) {
    return [(column(cell) + .5) * cssWidth / world.width, (row(cell) + .5) * cssHeight / world.height];
  }

  function draw(frame) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const marker = [width, height, ratio, frame.seen.size, frame.visited.size, frame.cell, frame.phase, frame.seals, frame.relic].join(':');
    if (!width || !height || marker === last) return;
    last = marker;
    cssWidth = width;
    cssHeight = height;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const tileWidth = width / world.width;
    const tileHeight = height / world.height;
    for (const cell of frame.seen) {
      const [x, y] = cellPoint(cell);
      context.fillStyle = frame.visited.has(cell) ? '#ba9e623b' : '#64708228';
      context.fillRect(x - tileWidth * .42, y - tileHeight * .42, tileWidth * .84, tileHeight * .84);
    }
    for (const edge of world.edges) {
      if (!frame.seen.has(edge.a) && !frame.seen.has(edge.b)) continue;
      if ((!frame.seen.has(edge.a) || !frame.seen.has(edge.b)) && !edge.phase) continue;
      const [x, y] = cellPoint(edge.a);
      const [toX, toY] = cellPoint(edge.b);
      context.lineWidth = edge.phase ? 1.7 : 1.13;
      context.strokeStyle = edge.phase ? COLORS[edge.phase] : '#a8acaa88';
      context.setLineDash(!allowsPassage(edge, frame.phase) ? [1.7, 1.9] : []);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(toX, toY);
      context.stroke();
    }
    context.setLineDash([]);
    context.font = 'bold ' + Math.max(7, Math.min(10, tileWidth)) + 'px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const [cell, object] of world.landmarks) {
      if (!frame.seen.has(cell) || !symbols[object.kind]) continue;
      const [x, y] = cellPoint(cell);
      context.fillStyle = object.phase ? COLORS[object.phase] : '#e9d4a0';
      context.fillText(symbols[object.kind], x, y);
    }
    const [x, y] = cellPoint(frame.cell);
    context.fillStyle = '#fff0af';
    context.strokeStyle = '#18170f';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, Math.max(2.4, tileWidth * .29), 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }

  function hitTest(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    const x = Math.floor((clientX - box.left) / box.width * world.width);
    const y = Math.floor((clientY - box.top) / box.height * world.height);
    return x >= 0 && y >= 0 && x < world.width && y < world.height ? id(x, y) : null;
  }

  return { draw, hitTest };
}
