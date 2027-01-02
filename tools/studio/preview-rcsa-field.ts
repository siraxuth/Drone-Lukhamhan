import { readFileSync, writeFileSync } from 'node:fs';
import { duelCourses, teamColors } from '../../src/field/duel';
import { rcsa2027, rcsa2027Course } from '../../src/field/rcsa-2027';

const { field, mission, rows } = rcsa2027;
const course = rcsa2027Course(duelCourses[0].config);
const pixel = 756 / field;
const left = 90, top = 120;
const x = (m: number) => left + (m + field / 2) * pixel;
const y = (m: number) => top + (field / 2 - m) * pixel;
const texture = readFileSync('public/field/duel-2027.webp').toString('base64');
const stations = course.objects.flatMap(o => {
  if (!o.team || !o.lane || (o.type !== 'platform' && o.type !== 'hoop')) return [];
  const color = teamColors[o.team];
  const dy = o.type === 'hoop' ? -22 : -37;
  return `<g transform="translate(${x(o.x)} ${y(o.y) + dy})">
    <circle r="9" fill="#141d27" stroke="${color}" stroke-width="1.2"/>
    <text y="3.9" fill="#f8fafc" text-anchor="middle" font-size="11">${o.lane}</text>
  </g>`;
}).join('');
function dim(x1: number, y1: number, x2: number, y2: number, label: string, side = false) {
  const labelX = (x1 + x2) / 2 + (side ? 12 : 0);
  const labelY = (y1 + y2) / 2 + (side ? 4 : -8);
  return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#ffcf78" stroke-width="1.5" marker-start="url(#arrow)" marker-end="url(#arrow)"/>
    <text x="${labelX}" y="${labelY}" text-anchor="${side ? 'start' : 'middle'}" font-size="14" fill="#ffcf78" stroke="#171f29" stroke-width="5" paint-order="stroke">${label}</text>`;
}
const dims = [
  dim(x(-field / 2), 922, x(field / 2), 922, field.toFixed(2) + ' m'),
  dim(x(-mission / 2), 900, x(mission / 2), 900, '8.00 m'),
  dim(x(-3.5), 106, x(3.5), 106, '7.00 m'),
  dim(x(2.1), y(rows.target) + 51, x(3.5), y(rows.target) + 51, '1.40 m'),
  dim(877, y(mission / 2), 877, y(-mission / 2), mission.toFixed(2) + ' m', true),
  ...([
    ['takeoff', 'arch', '1.00 m'], ['arch', 'checkpoint', '1.00 m'],
    ['checkpoint', 'circle', '1.40 m'], ['circle', 'reload', '1.80 m'], ['reload', 'target', '1.80 m'],
  ] as const).map(([a, b, label]) => dim(958, y(rows[a]), 958, y(rows[b]), label, true)),
].join('');
writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="960" viewBox="0 0 1050 960">
<defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto-start-reverse"><path d="M0 0l6 3-6 3z" fill="#ffcf78"/></marker></defs>
<rect width="1050" height="960" fill="#131922"/><g font-family="DejaVu Sans, sans-serif">
<text x="90" y="54" fill="#f8fafc" font-size="30" font-weight="bold">RCSA Drone Mission 2027</text>
<text x="90" y="78" fill="#a8b5c8" font-size="15">Studio field layout · measured layout · top view</text>
<image href="data:image/webp;base64,${texture}" x="${left}" y="${top}" width="${field * pixel}" height="${field * pixel}"/>
${stations}${dims}</g></svg>`);
