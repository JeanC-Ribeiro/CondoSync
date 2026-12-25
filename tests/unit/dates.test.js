import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDays,
  formatDateBR,
  isValidDateOnly,
  parseDateTimeInput,
  startOfWeek,
  zonedLocalToDate,
} from '../../src/utils/dates.js';

describe('datas', () => {
  it('interpreta horário local no fuso de São Paulo', () => {
    assert.equal(zonedLocalToDate('2026-03-10T09:30').toISOString(), '2026-03-10T12:30:00.000Z');
    assert.equal(zonedLocalToDate('2026-12-31T23:59:59').toISOString(), '2027-01-01T02:59:59.000Z');
    assert.equal(zonedLocalToDate('10/03/2026'), null);
  });

  it('aceita ISO com fuso explícito e rejeita formatos ambíguos', () => {
    assert.equal(parseDateTimeInput('2026-03-10T09:30:00Z').toISOString(), '2026-03-10T09:30:00.000Z');
    assert.equal(parseDateTimeInput('2026-03-10T09:30:00-03:00').toISOString(), '2026-03-10T12:30:00.000Z');
    assert.equal(parseDateTimeInput('amanhã'), null);
    assert.equal(parseDateTimeInput(1234), null);
    assert.equal(parseDateTimeInput(new Date('x')), null);
  });

  it('valida datas de calendário reais', () => {
    assert.equal(isValidDateOnly('2028-02-29'), true);
    assert.equal(isValidDateOnly('2027-02-29'), false);
    assert.equal(isValidDateOnly('2026-13-01'), false);
    assert.equal(isValidDateOnly('2026-1-01'), false);
  });

  it('calcula dias e início da semana (segunda-feira)', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(startOfWeek('2026-12-24'), '2026-12-21');
    assert.equal(startOfWeek('2026-12-27'), '2026-12-21');
    assert.equal(startOfWeek('2026-12-21'), '2026-12-21');
  });

  it('formata datas no padrão brasileiro', () => {
    assert.equal(formatDateBR('2026-12-24'), '24/12/2026');
    assert.equal(formatDateBR(null), '—');
  });
});
