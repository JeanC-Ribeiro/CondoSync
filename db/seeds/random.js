import { addDays, todayInAppZone, zonedLocalToDate } from '../../src/utils/dates.js';

export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (probability) => next() < probability,
    shuffle: (items) => {
      const copy = [...items];
      for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(next() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
      }
      return copy;
    },
    weighted: (weights) => {
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let roll = next() * total;
      for (let index = 0; index < weights.length; index += 1) {
        roll -= weights[index];
        if (roll < 0) {
          return index;
        }
      }
      return weights.length - 1;
    },
  };
}

export function hashString(value) {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function at(daysOffset, hour, minute = 0) {
  const date = addDays(todayInAppZone(), daysOffset);
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return zonedLocalToDate(`${date}T${hh}:${mm}`);
}

export function notAfterNow(date) {
  const limit = new Date(Date.now() - 60000);
  return date > limit ? limit : date;
}

export function pastAt(daysAgo, hour, minute = 0) {
  const date = at(-daysAgo, hour, minute);
  return date > new Date(Date.now() - 60000) ? at(-daysAgo - 1, hour, minute) : date;
}

export function plusMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000);
}

const FIRST_NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Daniel',
  'Eduarda',
  'Felipe',
  'Gabriela',
  'Henrique',
  'Isabela',
  'João',
  'Larissa',
  'Marcelo',
  'Natália',
  'Otávio',
  'Paula',
  'Rafael',
  'Sabrina',
  'Thiago',
  'Valéria',
  'William',
  'Yasmin',
  'André',
  'Beatriz',
  'Caio',
  'Débora',
  'Elias',
  'Fernanda',
  'Gustavo',
  'Helena',
  'Igor',
  'Juliana',
  'Kléber',
  'Lívia',
  'Mateus',
  'Nicole',
  'Pedro',
  'Renata',
  'Samuel',
  'Tatiane',
  'Vinícius',
  'Aline',
  'Lucas',
  'Mariana',
  'Rodrigo',
  'Camila',
  'Diego',
  'Letícia',
  'Murilo',
];

const LAST_NAMES = [
  'Albuquerque',
  'Barbosa',
  'Cardoso',
  'Duarte',
  'Esteves',
  'Figueira',
  'Guimarães',
  'Holanda',
  'Iório',
  'Jardim',
  'Lacerda',
  'Macedo',
  'Nogueira',
  'Oliveira',
  'Pacheco',
  'Queiroz',
  'Rezende',
  'Sampaio',
  'Teixeira',
  'Valadares',
  'Xavier',
  'Zanetti',
  'Brandão',
  'Coutinho',
  'Damasceno',
  'Fontes',
  'Goulart',
  'Leme',
  'Moreira',
  'Prado',
  'Quintela',
  'Rocha',
  'Siqueira',
  'Toledo',
];

export function fictionalName(random) {
  return `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)} ${random.pick(LAST_NAMES)}`;
}

export function emailFor(name, index) {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(' ')
    .slice(0, 2)
    .join('.');
  return `${base}.${index}@example.com`;
}

export function fictionalPhone(index) {
  return `(11) 95555-${String(1000 + (index % 9000)).padStart(4, '0')}`;
}

export function birthDate(random) {
  const year = random.int(1952, 2006);
  const month = String(random.int(1, 12)).padStart(2, '0');
  const day = String(random.int(1, 28)).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function visitorDocument(random) {
  return `RG ${random.int(10, 59)}.${random.int(100, 999)}.${random.int(100, 999)}-${random.int(0, 9)}`;
}
