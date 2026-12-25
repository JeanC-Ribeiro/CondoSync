import PDFDocument from 'pdfkit';
import { formatDateBR, formatDateTimeBR } from '../../utils/dates.js';

const COLORS = {
  navy: '#0B2545',
  petrol: '#13505B',
  teal: '#14B8A6',
  text: '#1F2937',
  muted: '#64748B',
  line: '#D9E2EC',
  zebra: '#F3F7FA',
};

const MARGIN = 40;

function drawLogoMark(doc, x, y, size) {
  const unit = size / 32;
  doc.save();
  doc.roundedRect(x, y, size, size, 7 * unit).fill(COLORS.navy);
  doc
    .moveTo(x + 8 * unit, y + 23 * unit)
    .lineTo(x + 8 * unit, y + 13 * unit)
    .lineTo(x + 16 * unit, y + 8 * unit)
    .lineTo(x + 24 * unit, y + 13 * unit)
    .lineTo(x + 24 * unit, y + 23 * unit)
    .lineWidth(2.4 * unit)
    .lineJoin('round')
    .stroke(COLORS.teal);
  doc.circle(x + 16 * unit, y + 18 * unit, 2.6 * unit).fill('#FFFFFF');
  doc.restore();
}

export function createReport({ title, condominio, periodo, subtitle }) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN + 18, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: `${title} — ${condominio.nome}`, Author: 'CondoSync', Creator: 'CondoSync' },
  });
  const width = doc.page.width - MARGIN * 2;

  drawLogoMark(doc, MARGIN, MARGIN, 30);
  doc
    .fillColor(COLORS.navy)
    .font('Helvetica-Bold')
    .fontSize(15)
    .text('CondoSync', MARGIN + 40, MARGIN + 2);
  doc
    .fillColor(COLORS.muted)
    .font('Helvetica')
    .fontSize(8)
    .text('Smart Condominium Management', MARGIN + 40, MARGIN + 19);
  doc
    .fillColor(COLORS.muted)
    .fontSize(8)
    .text(`Gerado em ${formatDateTimeBR(new Date())}`, MARGIN, MARGIN + 4, { width, align: 'right' });
  doc
    .moveTo(MARGIN, MARGIN + 42)
    .lineTo(MARGIN + width, MARGIN + 42)
    .lineWidth(1)
    .stroke(COLORS.line);

  doc.y = MARGIN + 54;
  doc.fillColor(COLORS.petrol).font('Helvetica-Bold').fontSize(17).text(title, MARGIN, doc.y, { width });
  doc.moveDown(0.2);
  doc.fillColor(COLORS.text).font('Helvetica').fontSize(10).text(condominio.nome, { width });
  if (periodo) {
    doc
      .fillColor(COLORS.muted)
      .fontSize(9)
      .text(`Período: ${formatDateBR(periodo.de)} a ${formatDateBR(periodo.ate)}`, { width });
  }
  if (subtitle) {
    doc.fillColor(COLORS.muted).fontSize(9).text(subtitle, { width });
  }
  doc.moveDown(0.8);

  return { doc, width };
}

function ensureSpace(doc, height) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + height > bottom) {
    doc.addPage();
    return true;
  }
  return false;
}

export function sectionTitle(doc, text) {
  ensureSpace(doc, 40);
  doc.moveDown(0.4);
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11.5).text(text, MARGIN);
  doc.moveDown(0.3);
}

export function paragraph(doc, text, { muted = false } = {}) {
  ensureSpace(doc, 20);
  doc
    .fillColor(muted ? COLORS.muted : COLORS.text)
    .font('Helvetica')
    .fontSize(9)
    .text(text, MARGIN);
  doc.moveDown(0.3);
}

export function keyValues(doc, entries, width) {
  const columnWidth = width / Math.min(entries.length, 4);
  ensureSpace(doc, 46);
  const top = doc.y;
  entries.forEach(([label, value], index) => {
    const column = index % 4;
    const row = Math.floor(index / 4);
    const x = MARGIN + column * columnWidth;
    const y = top + row * 42;
    doc.roundedRect(x + 2, y, columnWidth - 6, 36, 4).fill(COLORS.zebra);
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(7.5)
      .text(label.toUpperCase(), x + 10, y + 6, { width: columnWidth - 20 });
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(String(value), x + 10, y + 17, { width: columnWidth - 20 });
  });
  doc.y = top + Math.ceil(entries.length / 4) * 42 + 4;
  doc.x = MARGIN;
}

function drawHeaderRow(doc, columns, widths) {
  const y = doc.y;
  const height = 18;
  doc
    .rect(
      MARGIN,
      y,
      widths.reduce((a, b) => a + b, 0),
      height
    )
    .fill(COLORS.petrol);
  let x = MARGIN;
  columns.forEach((column, index) => {
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(column.label, x + 4, y + 5, {
        width: widths[index] - 8,
        align: column.align ?? 'left',
        lineBreak: false,
        ellipsis: true,
      });
    x += widths[index];
  });
  doc.y = y + height;
}

export function table(doc, { columns, rows, width, emptyMessage = 'Nenhum registro encontrado.' }) {
  const totalWeight = columns.reduce((sum, column) => sum + (column.weight ?? 1), 0);
  const widths = columns.map((column) => ((column.weight ?? 1) / totalWeight) * width);
  ensureSpace(doc, 40);
  drawHeaderRow(doc, columns, widths);
  if (rows.length === 0) {
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica-Oblique')
      .fontSize(8.5)
      .text(emptyMessage, MARGIN + 4, doc.y + 6);
    doc.moveDown(0.8);
    return;
  }
  rows.forEach((row, rowIndex) => {
    doc.font('Helvetica').fontSize(8);
    const cells = columns.map((column) => String(column.value(row) ?? '—'));
    const heights = cells.map((cell, index) => doc.heightOfString(cell, { width: widths[index] - 8 }));
    const height = Math.max(16, Math.max(...heights) + 8);
    if (ensureSpace(doc, height)) {
      drawHeaderRow(doc, columns, widths);
    }
    const y = doc.y;
    if (rowIndex % 2 === 1) {
      doc.rect(MARGIN, y, width, height).fill(COLORS.zebra);
    }
    let x = MARGIN;
    cells.forEach((cell, index) => {
      doc
        .fillColor(COLORS.text)
        .font('Helvetica')
        .fontSize(8)
        .text(cell, x + 4, y + 4, { width: widths[index] - 8, align: columns[index].align ?? 'left' });
      x += widths[index];
    });
    doc
      .moveTo(MARGIN, y + height)
      .lineTo(MARGIN + width, y + height)
      .lineWidth(0.5)
      .stroke(COLORS.line);
    doc.y = y + height;
  });
  doc.x = MARGIN;
  doc.moveDown(0.6);
}

export function barList(doc, { items, width, label, value }) {
  const max = Math.max(1, ...items.map(value));
  items.forEach((item) => {
    ensureSpace(doc, 20);
    const y = doc.y;
    const labelWidth = width * 0.38;
    const barWidth = (width * 0.5 * value(item)) / max;
    doc
      .fillColor(COLORS.text)
      .font('Helvetica')
      .fontSize(8.5)
      .text(label(item), MARGIN, y + 2, { width: labelWidth - 8, lineBreak: false, ellipsis: true });
    doc.roundedRect(MARGIN + labelWidth, y + 1, Math.max(barWidth, 2), 11, 2).fill(COLORS.teal);
    doc
      .fillColor(COLORS.navy)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(String(value(item)), MARGIN + labelWidth + barWidth + 6, y + 2);
    doc.y = y + 17;
  });
  doc.x = MARGIN;
  doc.moveDown(0.5);
}

function addFooters(doc) {
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const bottom = doc.page.height - MARGIN + 4;
    doc.page.margins.bottom = 0;
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        'CondoSync — documento gerado automaticamente com dados do sistema. Uso interno.',
        MARGIN,
        bottom,
        {
          width: doc.page.width - MARGIN * 2,
          align: 'left',
          lineBreak: false,
        }
      )
      .text(`Página ${index + 1} de ${range.count}`, MARGIN, bottom, {
        width: doc.page.width - MARGIN * 2,
        align: 'right',
        lineBreak: false,
      });
  }
}

export function finalizeReport(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    addFooters(doc);
    doc.end();
  });
}
