/** Rysowanie boiska na płótnie 1120 × 600 (boisko 1000 × 600 i po 60 px na bramki). */
import { BR, GOAL, H, POSTS, PR, W } from './kopankaEngine';
import type { Boost } from './kopanka';

export interface Scene {
  ball: { x: number; y: number; angle: number };
  boost: [Boost, number, number] | null;
  time: number;
  /** Ostatnie pozycje szybkiej piłki. */
  trail: { x: number; y: number }[];
  /** Konfetti po golu: sekundy od gola i strona bramki (0 = lewa). */
  burst: { age: number; side: 0 | 1 } | null;
  players: { x: number; y: number; team: 0 | 1; mine: boolean; flags: number; stamina: number; number: number; name: string }[];
}

const INK = '#1f2147';
const TEAM = ['#ff8a3d', '#4f7cff'];
const K = 10;
const SIDE = 60;

export function drawPitch(g: CanvasRenderingContext2D, scene: Scene): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#2f8f4e';
  g.fillRect(0, 0, 1120, 600);
  g.translate(SIDE, 0);
  for (let i = 0; i < 10; i++) {
    g.fillStyle = i % 2 ? '#5cc46b' : '#52b862';
    g.fillRect(i * 100, 0, 100, H * K);
  }

  const line = (path: () => void, color = '#ffffffd9', width = 5) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    path();
    g.stroke();
  };
  line(() => {
    g.rect(4, 4, W * K - 8, H * K - 8);
    g.moveTo((W / 2) * K, 4);
    g.lineTo((W / 2) * K, H * K - 4);
    g.moveTo((W / 2 + 9) * K, (H / 2) * K);
    g.arc((W / 2) * K, (H / 2) * K, 90, 0, Math.PI * 2);
    g.rect(4, 130, 140, 340);
    g.rect(W * K - 144, 130, 140, 340);
  });

  const top = ((H - GOAL) / 2) * K;
  for (const team of [0, 1]) {
    const x = team ? W * K : -SIDE + 6;
    g.fillStyle = `${TEAM[team]}cc`;
    g.fillRect(x, top, SIDE - 6, GOAL * K);
    line(() => {
      for (let i = 0; i <= SIDE - 6; i += 13.5) { g.moveTo(x + i, top); g.lineTo(x + i, top + GOAL * K); }
      for (let i = 0; i <= GOAL * K; i += 22) { g.moveTo(x, top + i); g.lineTo(x + SIDE - 6, top + i); }
    }, '#ffffff99', 2);
    line(() => g.rect(x, top, SIDE - 6, GOAL * K), INK, 6);
  }

  const circle = (x: number, y: number, r: number, fill: string | null, stroke = INK, width = 5) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  };
  for (const p of POSTS) circle(p.x * K, p.y * K, 10, '#fff');

  if (scene.boost) {
    const [kind, x, y] = scene.boost;
    const r = 24 + Math.sin(scene.time * 5) * 3;
    circle(x * K, y * K, r, { turbo: '#ffc928', strong: '#ff6b6b', freeze: '#9be7ff' }[kind]);
    g.fillStyle = INK;
    g.lineWidth = 5;
    g.save();
    g.translate(x * K, y * K);
    if (kind === 'turbo') shape(g, [[4, -17], [-11, 3], [-1, 3], [-5, 17], [11, -4], [1, -4]]);
    else if (kind === 'strong') shape(g, [[0, -17], [11, -2], [10, 10], [0, 16], [-10, 10], [-11, -1], [-4, 2]]);
    else line(() => { for (let a = 0; a < 3; a++) { const c = Math.cos((a * Math.PI) / 3) * 16; const s = Math.sin((a * Math.PI) / 3) * 16; g.moveTo(-c, -s); g.lineTo(c, s); } }, INK, 4);
    g.restore();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const p of scene.players) {
    const x = p.x * K;
    const y = p.y * K;
    g.fillStyle = '#00000033';
    g.beginPath();
    g.ellipse(x + 3, y + 8, PR * K, PR * K * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    if (p.flags & 1) circle(x, y, PR * K + 9, null, '#ffc928', 5);
    if (p.flags & 2) circle(x, y, PR * K + 14, null, '#ff6b6b', 5);
    if (p.mine) circle(x, y, PR * K + 5, null, '#ffe14d', 7);
    circle(x, y, PR * K, p.flags & 4 ? '#bfeaff' : TEAM[p.team]);
    g.fillStyle = p.flags & 4 ? INK : '#fff';
    g.font = '900 24px Nunito, system-ui, sans-serif';
    g.fillText(String(p.number), x, y + 1);
    g.font = '800 19px Nunito, system-ui, sans-serif';
    g.lineWidth = 4;
    g.strokeStyle = INK;
    g.fillStyle = '#fff';
    const below = y + PR * K + (p.mine ? 30 : 20);
    g.strokeText(p.name, x, below);
    g.fillText(p.name, x, below);
    if (p.mine) {
      g.fillStyle = INK;
      g.fillRect(x - 24, y + PR * K + 9, 48, 9);
      g.fillStyle = p.stamina > 0.25 ? '#ffe14d' : '#ff6b6b';
      g.fillRect(x - 22, y + PR * K + 11, 44 * p.stamina, 5);
    }
  }

  scene.trail.forEach((p, i) => {
    g.fillStyle = `rgb(255 255 255 / ${(i + 1) / scene.trail.length / 3})`;
    g.beginPath();
    g.arc(p.x * K, p.y * K, BR * K * (0.4 + (0.6 * i) / scene.trail.length), 0, Math.PI * 2);
    g.fill();
  });

  const { x, y, angle } = scene.ball;
  g.fillStyle = '#00000033';
  g.beginPath();
  g.ellipse(x * K + 3, y * K + 6, BR * K, BR * K * 0.8, 0, 0, Math.PI * 2);
  g.fill();
  circle(x * K, y * K, BR * K, '#fff', INK, 4);
  g.fillStyle = INK;
  g.save();
  g.translate(x * K, y * K);
  g.rotate(angle);
  shape(g, [[0, -6], [6, -2], [4, 5], [-4, 5], [-6, -2]]);
  g.restore();

  if (scene.burst && scene.burst.age < 1.6) {
    const { age, side } = scene.burst;
    const from = side ? W * K : 0;
    for (let i = 0; i < 70; i++) {
      // Rozrzut z numeru kawałka: bez losowania w każdej klatce.
      const angle = ((i * 137.5) % 140 - 70) * (Math.PI / 180);
      const speed = 220 + ((i * 53) % 380);
      const cx = from + (side ? -1 : 1) * Math.cos(angle) * speed * age;
      const cy = (H / 2) * K + Math.sin(angle) * speed * age + 260 * age * age;
      g.globalAlpha = Math.max(0, 1 - age / 1.6);
      g.fillStyle = ['#ffc928', '#ff6b6b', '#4f7cff', '#fff', '#ff8fc7'][i % 5];
      g.fillRect(cx, cy, 12, 8);
    }
    g.globalAlpha = 1;
  }
}

function shape(g: CanvasRenderingContext2D, points: [number, number][]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}
