import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.local',
  'storage',
  'coverage',
  'playwright-report',
  'test-results',
  '.playwright-mcp',
  'docs',
]);
const HASH_FILES = new Set(['Dockerfile', '.dockerignore', '.gitignore', '.env.example', '.prettierignore']);
const REGEX_PRECEDING = new Set([
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
]);
const REGEX_KEYWORDS = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'yield',
  'await',
]);

function listFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORIES.has(entry.name)) {
        files.push(...listFiles(path.join(directory, entry.name)));
      }
    } else {
      files.push(path.join(directory, entry.name));
    }
  }
  return files;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function previousSignificant(text, index) {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(text[cursor])) {
    cursor -= 1;
  }
  if (cursor < 0) {
    return { char: '', word: '' };
  }
  let start = cursor;
  while (start > 0 && /[\w$]/.test(text[start - 1])) {
    start -= 1;
  }
  return { char: text[cursor], word: text.slice(start, cursor + 1) };
}

function skipString(text, index, quote) {
  let cursor = index + 1;
  while (cursor < text.length && text[cursor] !== quote) {
    if (text[cursor] === '\\') {
      cursor += 1;
    }
    if (text[cursor] === '\n' && quote !== '`') {
      return cursor;
    }
    cursor += 1;
  }
  return cursor;
}

function skipRegex(text, index) {
  let cursor = index + 1;
  let inClass = false;
  while (cursor < text.length && text[cursor] !== '\n') {
    const char = text[cursor];
    if (char === '\\') {
      cursor += 2;
      continue;
    }
    if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) return cursor;
    cursor += 1;
  }
  return cursor;
}

function scanJavaScript(text) {
  const findings = [];
  const templateDepth = [];
  let index = text.startsWith('#!') ? text.indexOf('\n') : 0;
  while (index < text.length && index >= 0) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '/' && next === '/') {
      findings.push(lineOf(text, index));
      index = text.indexOf('\n', index);
      if (index < 0) break;
      continue;
    }
    if (char === '/' && next === '*') {
      findings.push(lineOf(text, index));
      const end = text.indexOf('*/', index + 2);
      index = end < 0 ? text.length : end + 2;
      continue;
    }
    if (char === "'" || char === '"') {
      index = skipString(text, index, char) + 1;
      continue;
    }
    if (char === '`') {
      let cursor = index + 1;
      while (cursor < text.length && text[cursor] !== '`') {
        if (text[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (text[cursor] === '$' && text[cursor + 1] === '{') {
          templateDepth.push(0);
          break;
        }
        cursor += 1;
      }
      index = text[cursor] === '`' ? cursor + 1 : cursor + 2;
      continue;
    }
    if (templateDepth.length > 0) {
      if (char === '{') {
        templateDepth[templateDepth.length - 1] += 1;
      } else if (char === '}') {
        if (templateDepth[templateDepth.length - 1] === 0) {
          templateDepth.pop();
          let cursor = index + 1;
          while (cursor < text.length && text[cursor] !== '`') {
            if (text[cursor] === '\\') {
              cursor += 2;
              continue;
            }
            if (text[cursor] === '$' && text[cursor + 1] === '{') {
              templateDepth.push(0);
              break;
            }
            cursor += 1;
          }
          index = text[cursor] === '`' ? cursor + 1 : cursor + 2;
          continue;
        }
        templateDepth[templateDepth.length - 1] -= 1;
      }
    }
    if (char === '/') {
      const previous = previousSignificant(text, index);
      if (!previous.char || REGEX_PRECEDING.has(previous.char) || REGEX_KEYWORDS.has(previous.word)) {
        index = skipRegex(text, index) + 1;
        continue;
      }
    }
    index += 1;
  }
  return findings;
}

function scanBlockComments(text, open, close) {
  const findings = [];
  let index = text.indexOf(open);
  while (index >= 0) {
    findings.push(lineOf(text, index));
    const end = text.indexOf(close, index + open.length);
    if (end < 0) break;
    index = text.indexOf(open, end + close.length);
  }
  return findings;
}

function scanSql(text) {
  const findings = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "'") {
      index = text.indexOf("'", index + 1);
      if (index < 0) break;
      index += 1;
      continue;
    }
    if (char === '-' && text[index + 1] === '-') {
      findings.push(lineOf(text, index));
      index = text.indexOf('\n', index);
      if (index < 0) break;
      continue;
    }
    if (char === '/' && text[index + 1] === '*') {
      findings.push(lineOf(text, index));
      const end = text.indexOf('*/', index + 2);
      index = end < 0 ? text.length : end + 2;
      continue;
    }
    index += 1;
  }
  return findings;
}

function scanHashLines(text) {
  return text
    .split('\n')
    .map((line, position) => (/^\s*#/.test(line) ? position + 1 : null))
    .filter(Boolean);
}

function scannerFor(file) {
  const base = path.basename(file);
  const extension = path.extname(file).toLowerCase();
  if (['.js', '.mjs', '.cjs'].includes(extension)) return scanJavaScript;
  if (extension === '.css') return (text) => scanBlockComments(text, '/*', '*/');
  if (['.html', '.svg', '.xml'].includes(extension)) return (text) => scanBlockComments(text, '<!--', '-->');
  if (extension === '.sql') return scanSql;
  if (['.yml', '.yaml', '.sh', '.toml'].includes(extension) || HASH_FILES.has(base)) return scanHashLines;
  return null;
}

function main() {
  const files = listFiles(ROOT);
  const problems = [];
  let scanned = 0;
  for (const file of files) {
    const scanner = scannerFor(file);
    if (!scanner) continue;
    scanned += 1;
    const text = fs.readFileSync(file, 'utf8');
    for (const line of scanner(text)) {
      problems.push(`${path.relative(ROOT, file)}:${line}`);
    }
    for (const marker of ['TODO', 'FIXME', 'XXX']) {
      const pattern = new RegExp(`\\b${marker}\\b`);
      text.split('\n').forEach((content, position) => {
        if (pattern.test(content) && !file.endsWith('check-comments.js')) {
          problems.push(`${path.relative(ROOT, file)}:${position + 1} (${marker})`);
        }
      });
    }
  }
  if (problems.length > 0) {
    console.log(`Comentários ou marcadores encontrados em ${problems.length} ponto(s):`);
    for (const problem of problems) {
      console.log(`  ${problem}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`Nenhum comentário encontrado em ${scanned} arquivo(s) de código-fonte.`);
}

main();
