import { PDFDocument } from 'pdfkit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cadUsdRate, totals } from '../src/domain.mjs';

const logo = fileURLToPath(new URL('../web/assets/tc-international-logo.png', import.meta.url));
const fontFile = ['/System/Library/Fonts/Hiragino Sans GB.ttc', '/System/Library/Fonts/STHeiti Medium.ttc'].find(existsSync);
const fontName = fontFile?.includes('Hiragino') ? 'HiraginoSansGB-W3' : 'STHeitiSC-Medium';
const red = '#ae1018';
const ink = '#28343c';
const muted = '#73828a';
const money = (value, currency) => new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(Number(value));

export async function quotePdf(quote) {
  if (!fontFile) throw new Error('未找到可用于生成中文 PDF 的系统字体');
  const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: false, info: { Title: `内部报价存档 ${quote.code}` } });
  doc.registerFont('body', fontFile, fontName);
  const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const completed = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const text = (value, x, y, width, size = 10, color = ink, align = 'left') => {
    doc.font('body').fontSize(size).fillColor(color).text(String(value), x, y, { width, align, lineBreak: false, ellipsis: true });
  };
  const rule = (y) => doc.strokeColor('#e9e2e2').lineWidth(0.7).moveTo(40, y).lineTo(555, y).stroke();
  const page = () => { doc.addPage(); doc.fillColor('#ffffff').rect(0, 0, 595, 842).fill(); };
  page();
  text('INTERNAL ARCHIVE', 40, 46, 220, 9, red);
  text('内部报价存档', 40, 64, 280, 22, ink);
  doc.image(logo, 385, 47, { width: 170 });
  doc.fillColor('#fff5f5').rect(40, 112, 515, 43).fill();
  text('报价编号', 55, 125, 70, 10, muted);
  text(quote.code, 126, 123, 250, 12, red);
  const outcome = quote.outcome === 'won' ? '已成交' : quote.outcome === 'lost' ? '未成交' : '待标记';
  text(outcome, 445, 125, 94, 10, muted, 'right');
  const info = [['代理', quote.name], ['操作', quote.operator || '—'], ['运输方式', quote.mode], ['报价日期', quote.quoteDate]];
  info.forEach(([label, value], i) => { const x = 55 + i * 125; text(label, x, 174, 118, 9, muted); text(value, x, 191, 118, 11, ink); });
  doc.fillColor('#faf8f8').roundedRect(40, 226, 515, 42, 6).fill();
  text(`${quote.origin}   →   ${quote.destination}`, 55, 238, 480, 13, ink);

  const sides = [quote.costs, quote.prices];
  const headings = ['成本明细', '报价明细'];
  const table = (offset, y) => {
    const count = Math.min(9, Math.max(...sides.map(lines => lines.length - offset)));
    sides.forEach((lines, side) => {
      const x = 40 + side * 263;
      text(headings[side], x + 9, y, 235, 11, ink);
      doc.fillColor('#f3f5f6').rect(x, y + 23, 252, 25).fill();
      text('费用类目', x + 9, y + 30, 102, 9, muted);
      text('币种', x + 115, y + 30, 35, 9, muted);
      text('整票金额', x + 156, y + 30, 87, 9, muted, 'right');
      lines.slice(offset, offset + count).forEach((item, i) => {
        const rowY = y + 49 + i * 31;
        text(item.category, x + 9, rowY + 7, 100, 9);
        text(item.currency, x + 115, rowY + 7, 38, 9, muted);
        text(money(item.amount, item.currency), x + 154, rowY + 7, 89, 9, ink, 'right');
        doc.strokeColor('#edf0f1').moveTo(x, rowY + 30).lineTo(x + 252, rowY + 30).stroke();
      });
    });
    return y + 49 + count * 31;
  };
  let offset = 0, bottom = 0;
  const maxLines = Math.max(quote.costs.length, quote.prices.length);
  while (offset < maxLines) {
    if (offset) { page(); text(`内部报价存档 · ${quote.code}`, 40, 46, 515, 11, ink); bottom = table(offset, 86); }
    else bottom = table(offset, 290);
    offset += 9;
  }
  if (bottom > 600) page(), bottom = 70;
  const total = totals(quote);
  const totalsY = bottom + 20;
  rule(totalsY);
  text('售价总额', 310, totalsY + 15, 100, 10, muted);
  text(money(total.price, quote.currency), 410, totalsY + 15, 145, 11, ink, 'right');
  text('成本总额', 310, totalsY + 40, 100, 10, muted);
  text(money(total.cost, quote.currency), 410, totalsY + 40, 145, 11, ink, 'right');
  doc.fillColor('#fff1f1').rect(300, totalsY + 66, 255, 43).fill();
  doc.fillColor(red).rect(300, totalsY + 66, 3, 43).fill();
  text('预计利润', 311, totalsY + 79, 90, 11, red);
  text(money(total.profit, quote.currency), 405, totalsY + 75, 140, 16, red, 'right');
  text('利润率', 310, totalsY + 120, 100, 10, muted);
  text(total.margin === null ? '无法计算' : `${total.margin}%`, 410, totalsY + 119, 145, 12, ink, 'right');
  let notesY = totalsY + 155;
  if (notesY > 720) { page(); notesY = 70; }
  rule(notesY);
  text('汇率快照', 40, notesY + 17, 130, 11, ink);
  text(`1 CAD = ${cadUsdRate(quote.rate.usdCad)} USD · ${quote.rate.date} · ${quote.rate.source}`, 40, notesY + 39, 515, 10, muted);
  text('备注', 40, notesY + 68, 130, 11, ink);
  doc.font('body').fontSize(10).fillColor(muted).text(quote.notes || '无', 40, notesY + 90, { width: 515 });
  doc.end();
  return completed;
}
