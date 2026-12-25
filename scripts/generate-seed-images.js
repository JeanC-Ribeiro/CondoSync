import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createRandom } from '../db/seeds/random.js';

const OUTPUT = path.resolve(import.meta.dirname, '..', 'public', 'assets', 'seed');

const PALETTES = {
  aurora: {
    sky: ['#FDE8D7', '#F7B89A', '#E4877A'],
    building: ['#1F3B5C', '#284B73', '#16324F'],
    accent: '#14B8A6',
    sun: '#FFF4E0',
  },
  btower: {
    sky: ['#D9EEF7', '#9CC9E0', '#5B8DB8'],
    building: ['#0B2545', '#13315C', '#1B3A66'],
    accent: '#22D3EE',
    sun: '#FFFFFF',
  },
  urban: {
    sky: ['#E3F4EE', '#A7DCCB', '#5FB49C'],
    building: ['#13505B', '#0F3D45', '#1C6370'],
    accent: '#F59E0B',
    sun: '#FFF9E6',
  },
  teal: {
    sky: ['#E0F7F4', '#99E2D7', '#3BB7A7'],
    building: ['#0B2545', '#13505B', '#134E4A'],
    accent: '#FDE68A',
    sun: '#FFFFFF',
  },
  navy: {
    sky: ['#1B2A4A', '#243B63', '#2F4F7F'],
    building: ['#0A1A33', '#0E223F', '#12294C'],
    accent: '#14B8A6',
    sun: '#F8FAFC',
  },
};

function skyline(random, palette, width, height, base) {
  const parts = [];
  let x = -20;
  while (x < width) {
    const w = random.int(70, 180);
    const h = random.int(height * 0.25, height * 0.62);
    const color = random.pick(palette.building);
    parts.push(`<rect x="${x}" y="${base - h}" width="${w}" height="${h + 40}" fill="${color}"/>`);
    const cols = Math.max(2, Math.floor(w / 26));
    const rows = Math.floor(h / 30);
    for (let row = 1; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (random.chance(0.55)) {
          parts.push(
            `<rect x="${x + 10 + col * ((w - 20) / cols)}" y="${base - h + row * 30}" width="${(w - 20) / cols - 8}" height="14" rx="2" fill="${palette.accent}" opacity="${(0.25 + random.next() * 0.5).toFixed(2)}"/>`
          );
        }
      }
    }
    x += w + random.int(-10, 18);
  }
  return parts.join('');
}

const OVERLAYS = {
  piscina: (w, h) =>
    `<g opacity="0.92"><rect x="0" y="${h * 0.72}" width="${w}" height="${h * 0.28}" fill="#38BDF8"/>` +
    Array.from(
      { length: 6 },
      (_, i) =>
        `<path d="M0 ${h * 0.76 + i * 26} q ${w / 16} -18 ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0 t ${w / 8} 0" stroke="#E0F2FE" stroke-width="5" fill="none" opacity="0.7"/>`
    ).join('') +
    '</g>',
  assembleia: (w, h) =>
    `<g fill="#0B2545" opacity="0.85">` +
    Array.from(
      { length: 9 },
      (_, i) =>
        `<circle cx="${w * 0.14 + i * w * 0.09}" cy="${h * 0.8}" r="26"/><rect x="${w * 0.14 + i * w * 0.09 - 32}" y="${h * 0.84}" width="64" height="80" rx="24"/>`
    ).join('') +
    `</g><rect x="${w * 0.36}" y="${h * 0.5}" width="${w * 0.28}" height="${h * 0.16}" rx="12" fill="#F8FAFC" opacity="0.9"/>`,
  seguranca: (w, h) =>
    `<path d="M${w / 2} ${h * 0.28} l ${w * 0.11} ${h * 0.06} v ${h * 0.16} c 0 ${h * 0.14} -${w * 0.06} ${h * 0.22} -${w * 0.11} ${h * 0.26} c -${w * 0.05} -${h * 0.04} -${w * 0.11} -${h * 0.12} -${w * 0.11} -${h * 0.26} v -${h * 0.16} z" fill="#14B8A6" stroke="#F8FAFC" stroke-width="10"/>` +
    `<path d="M${w / 2 - 44} ${h * 0.5} l 32 32 l 64 -64" stroke="#F8FAFC" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  manutencao: (w, h) =>
    `<g transform="translate(${w / 2} ${h * 0.5}) rotate(-35)"><rect x="-26" y="-40" width="52" height="260" rx="20" fill="#F59E0B"/><circle cx="0" cy="-80" r="80" fill="#F59E0B"/><rect x="-26" y="-170" width="52" height="96" fill="#0B2545"/></g>`,
  jardim: (w, h) =>
    Array.from(
      { length: 14 },
      (_, i) =>
        `<ellipse cx="${(i * w) / 13}" cy="${h * 0.86}" rx="${70 + (i % 3) * 20}" ry="${120 + (i % 4) * 25}" fill="${['#16A34A', '#15803D', '#22C55E'][i % 3]}" opacity="0.9"/>`
    ).join(''),
  evento: (w, h) =>
    `<path d="M0 ${h * 0.12} Q ${w / 2} ${h * 0.32} ${w} ${h * 0.12}" stroke="#F8FAFC" stroke-width="4" fill="none"/>` +
    Array.from(
      { length: 16 },
      (_, i) =>
        `<path d="M${(i * w) / 16 + 20} ${h * 0.12 + Math.sin((i / 15) * Math.PI) * h * 0.1} l 26 0 l -13 46 z" fill="${['#F59E0B', '#14B8A6', '#F43F5E', '#6366F1'][i % 4]}"/>`
    ).join(''),
  coworking: (w, h) =>
    Array.from(
      { length: 4 },
      (_, i) =>
        `<rect x="${w * 0.1 + i * w * 0.21}" y="${h * 0.7}" width="${w * 0.16}" height="16" rx="6" fill="#F8FAFC"/><rect x="${w * 0.13 + i * w * 0.21}" y="${h * 0.58}" width="${w * 0.1}" height="${h * 0.1}" rx="8" fill="#0B2545" stroke="#F8FAFC" stroke-width="4"/>`
    ).join(''),
};

function sceneSvg({ seed, palette, overlay, width = 1600, height = 900 }) {
  const random = createRandom(seed);
  const p = PALETTES[palette];
  const base = height * 0.9;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${p.sky[0]}"/><stop offset="0.55" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/>
  </linearGradient></defs>
  <rect width="${width}" height="${height}" fill="url(#sky)"/>
  <circle cx="${width * (0.65 + random.next() * 0.2)}" cy="${height * 0.26}" r="${height * 0.11}" fill="${p.sun}" opacity="0.85"/>
  ${skyline(random, p, width, height, base)}
  <rect x="0" y="${base}" width="${width}" height="${height - base}" fill="${p.building[2]}"/>
  ${overlay ? OVERLAYS[overlay](width, height) : ''}
</svg>`;
}

const LOGOS = {
  aurora: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="112" fill="#1F3B5C"/>
    <circle cx="256" cy="300" r="96" fill="#F7B89A"/>
    <g stroke="#FDE8D7" stroke-width="22" stroke-linecap="round">
      <path d="M256 120v52"/><path d="M128 176l36 36"/><path d="M384 176l-36 36"/><path d="M84 300h52"/><path d="M376 300h52"/>
    </g>
    <rect x="84" y="320" width="344" height="100" fill="#1F3B5C"/>
    <path d="M120 360h272" stroke="#14B8A6" stroke-width="20" stroke-linecap="round"/>
  </svg>`,
  btower: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="112" fill="#0B2545"/>
    <path d="M196 420V140l60-48 60 48v280z" fill="#13315C" stroke="#22D3EE" stroke-width="16" stroke-linejoin="round"/>
    <g fill="#22D3EE"><rect x="226" y="170" width="22" height="22" rx="4"/><rect x="264" y="170" width="22" height="22" rx="4"/>
    <rect x="226" y="224" width="22" height="22" rx="4"/><rect x="264" y="224" width="22" height="22" rx="4"/>
    <rect x="226" y="278" width="22" height="22" rx="4"/><rect x="264" y="278" width="22" height="22" rx="4"/></g>
    <path d="M120 420h272" stroke="#F8FAFC" stroke-width="18" stroke-linecap="round"/>
  </svg>`,
  urban: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="112" fill="#13505B"/>
    <rect x="110" y="170" width="140" height="230" rx="18" fill="#A7DCCB"/>
    <rect x="262" y="120" width="140" height="280" rx="18" fill="#F59E0B"/>
    <circle cx="256" cy="400" r="40" fill="#F8FAFC"/>
  </svg>`,
};

const SCENES = [
  ['aurora-capa', { seed: 11, palette: 'aurora', overlay: 'jardim' }],
  ['btower-capa', { seed: 22, palette: 'btower' }],
  ['urban-capa', { seed: 33, palette: 'urban', overlay: 'evento' }],
  ['noticia-piscina', { seed: 41, palette: 'teal', overlay: 'piscina' }],
  ['noticia-assembleia', { seed: 42, palette: 'aurora', overlay: 'assembleia' }],
  ['noticia-seguranca', { seed: 43, palette: 'navy', overlay: 'seguranca' }],
  ['noticia-manutencao', { seed: 44, palette: 'btower', overlay: 'manutencao' }],
  ['noticia-jardim', { seed: 45, palette: 'urban', overlay: 'jardim' }],
  ['noticia-evento', { seed: 46, palette: 'aurora', overlay: 'evento' }],
  ['noticia-coworking', { seed: 47, palette: 'teal', overlay: 'coworking' }],
  ['evento-festa', { seed: 48, palette: 'navy', overlay: 'evento' }],
];

async function render(name, svg, width) {
  const output = path.join(OUTPUT, `${name}.webp`);
  await sharp(Buffer.from(svg)).resize({ width }).webp({ quality: 80 }).toFile(output);
  return output;
}

async function main() {
  await fs.mkdir(OUTPUT, { recursive: true });
  for (const [name, options] of SCENES) {
    await render(name, sceneSvg(options), 1600);
    console.log(`Gerada: ${name}.webp`);
  }
  for (const [name, svg] of Object.entries(LOGOS)) {
    await render(`${name}-logo`, svg, 512);
    console.log(`Gerada: ${name}-logo.webp`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
