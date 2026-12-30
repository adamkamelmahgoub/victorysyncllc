/** Turns a signed contract into Victory Sync's branded PDF. It reads the small set of HTML tags that contract.js writes, and nothing else. */
// @ts-expect-error pdfkit has no types here
import PDFDocument from 'pdfkit';
import { BOLD, LOGO, REGULAR, SIGN } from './brand.js';

const NAVY = '#0A0F1E', VIOLET = '#6A48F2', MUTE = '#565D74', LINE = '#D5D8E3', PAPER = '#F5F6F9';
const M = 56, W = 612, H = 792, BODY = W - 2 * M, FLOOR = H - 62;
type Run = { t: string; b: boolean };
type Node = { tag: string; attrs: string; kids: (Node | string)[] };

const plain = (s: string) => s.replace(/&(lt|gt|quot|#39|amp);/g, (_, k: string) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[k] as string);
function parse(html: string): Node {
  const root: Node = { tag: 'root', attrs: '', kids: [] }, open = [root];
  for (const [part] of html.matchAll(/<[^>]+>|[^<]+/g)) {
    const at = open[open.length - 1];
    if (part[0] !== '<') { at.kids.push(plain(part.replace(/\s+/g, ' '))); continue; }
    const [, end, tag, attrs] = part.match(/^<(\/?)([a-z0-9]+)([^>]*)>$/i) || [];
    if (!tag) continue;
    if (end) { while (open.length > 1 && open.pop()!.tag !== tag); continue; }
    const node: Node = { tag, attrs, kids: [] };
    at.kids.push(node);
    if (!['br', 'hr', 'meta'].includes(tag)) open.push(node);
  }
  return root;
}
const runs = (n: Node, b = false): Run[] => n.kids.flatMap((k): Run[] => typeof k === 'string' ? [{ t: k, b }] : k.tag === 'br' ? [{ t: '\n', b }] : runs(k, b || k.tag === 'b' || k.tag === 'th'));
const flat = (n: Node) => runs(n).map((r) => r.t).join('');
const all = (n: Node, tag: string): Node[] => n.kids.flatMap((k) => typeof k === 'string' ? [] : k.tag === tag ? [k] : all(k, tag));

/** html: the saved contract. about: the lines beside the title. */
export function contractPDF(html: string, about: { company: string; date: string; status: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'LETTER', margins: { top: 64, bottom: 0, left: M, right: M }, bufferPages: true, font: null, info: { Title: `Marketing services agreement, ${about.company}`, Author: 'Victory Sync LLC' } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((yes, no) => { doc.on('data', (p: Buffer) => parts.push(p)); doc.on('end', () => yes(Buffer.concat(parts))); doc.on('error', no); });
  doc.registerFont('r', REGULAR); doc.registerFont('b', BOLD); doc.registerFont('s', SIGN);
  let y = 0;
  const page = () => { doc.addPage(); y = 64; };
  const room = (h: number) => { if (y + h > FLOOR) page(); };

  /** Breaks mixed regular and bold text into lines that fit. */
  type Word = { t: string; b: boolean; w: number };
  const wrap = (rs: Run[], width: number, size: number): Word[][] => {
    const lines: Word[][] = [[]]; let x = 0;
    for (const r of rs) for (const piece of r.t.split(/(\n)/)) {
      if (piece === '\n') { lines.push([]); x = 0; continue; }
      for (let t of piece.match(/\s+|[^\s]+/g) || []) {
        doc.font(r.b ? 'b' : 'r').fontSize(size);
        if (/^\s/.test(t)) { if (!x) continue; t = ' '; }
        while (t) {
          let bit = t, w = doc.widthOfString(bit);
          const glued = lines[lines.length - 1].at(-1);
          if (x + w > width && t !== ' ' && x && glued?.t === ' ') { lines.push([]); x = 0; }
          while (w > width && bit.length > 1) { bit = bit.slice(0, -1); w = doc.widthOfString(bit); }
          lines[lines.length - 1].push({ t: bit, b: r.b, w }); x += w; t = t.slice(bit.length);
          if (t) { lines.push([]); x = 0; }
        }
      }
    }
    return lines;
  };
  const draw = (line: Word[], x: number, top: number, size: number, color: string) => { for (const w of line) { doc.font(w.b ? 'b' : 'r').fontSize(size).fillColor(color).text(w.t, x, top, { lineBreak: false }); x += w.w; } };
  const text = (rs: Run[], x: number, width: number, size = 9.5, gap = 6, color = NAVY, mark = '') => {
    const lead = size * 1.5, lines = wrap(rs, width, size);
    room(Math.min(lines.length, 2) * lead);
    if (mark) doc.font('b').fontSize(size).fillColor(VIOLET).text(mark, x - 22, y, { lineBreak: false });
    lines.forEach((l, i) => { if (i) room(lead); draw(l, x, y, size, color); y += lead; });
    y += gap;
  };
  const table = (n: Node) => {
    const rows = all(n, 'tr').map((r) => ({ cells: r.kids.filter((k): k is Node => typeof k !== 'string'), attrs: r.attrs }));
    const cols = rows[0].cells.length, first = cols === 2 ? 0.36 : cols === 3 ? 0.62 : 0.4, long = cols === 2 && rows.some((r) => flat(r.cells[0]).length > 60);
    const w = (long ? [0.8, 0.2] : [first, ...Array(cols - 1).fill((1 - first) / (cols - 1))]).map((p) => p * BODY), size = 9, lead = size * 1.45;
    for (const r of rows) {
      const th = r.cells[0]?.tag === 'th', cells = r.cells.map((c, i) => wrap(runs(c), w[i] - 20, size)), h = Math.max(...cells.map((c) => c.length)) * lead + 13;
      room(h);
      if (th) doc.rect(M, y, BODY, h).fill(NAVY);
      let x = M;
      cells.forEach((c, i) => { c.forEach((l, j) => draw(l, x + (th ? 10 : i || cols > 2 ? 10 : 0), y + 7 + j * lead, size, th ? '#FFFFFF' : i ? NAVY : MUTE)); x += w[i]; });
      y += h;
      doc.moveTo(M, y).lineTo(M + BODY, y).lineWidth(0.6).strokeColor(LINE).stroke();
    }
    y += 16;
  };
  const signatures = (n: Node) => {
    const boxes = all(n, 'tr').map((r) => ({ who: r.kids[0] as Node, lines: flat(r.kids[1] as Node).split('\n'), signed: !/data-ours/.test(r.attrs) || all(r.kids[1] as Node, 'b').length > 0 }));
    const w = (BODY - 20) / 2, h = 150;
    room(h);
    boxes.forEach((s, i) => {
      const x = M + i * (w + 20), name = s.signed ? s.lines[0] : '';
      doc.roundedRect(x, y, w, h, 10).fill(PAPER);
      doc.font('b').fontSize(9).fillColor(MUTE).text(flat(s.who), x + 16, y + 16, { lineBreak: false });
      if (name) {
        // Allura covers western names. Any other name prints in the contract's own font.
        const f = /^[\x20-\x7e\u00c0-\u00ff’]+$/.test(name) ? 's' : 'b'; let size = f === 's' ? 32 : 17;
        while (doc.font(f).fontSize(size).widthOfString(name) > w - 32 && size > 8) size -= 1;
        doc.fillColor(NAVY).text(name, x + 16, y + 78 - size * 1.02, { lineBreak: false });
      }
      doc.moveTo(x + 16, y + 82).lineTo(x + w - 16, y + 82).lineWidth(0.8).strokeColor(name ? VIOLET : LINE).stroke();
      s.lines.forEach((l, j) => doc.font(j ? 'r' : 'b').fontSize(9).fillColor(j ? MUTE : NAVY).text(l, x + 16, y + 92 + j * 14, { lineBreak: false, width: w - 32 }));
    });
    y += h + 18;
  };

  // The first page opens with the logo and the title block.
  doc.image(LOGO, M, 34, { height: 27 });
  doc.font('b').fontSize(17).fillColor(NAVY).text('VictorySync', M + 45, 37, { lineBreak: false });
  doc.font('r').fontSize(9).fillColor(MUTE).text('victorysync.com', M, 42, { width: BODY, align: 'right' });
  doc.rect(0, 82, W, 176).fill(NAVY);
  doc.rect(0, 258, W, 4).fill(VIOLET);
  doc.font('b').fontSize(31).fillColor('#FFFFFF').text('Marketing services', M, 108, { lineBreak: false, characterSpacing: -0.8 }).text('agreement', M, 143, { lineBreak: false, characterSpacing: -0.8 });
  const name = wrap([{ t: about.company, b: true }], 196, 10.5).map((l) => l.map((w) => w.t).join('').trim()), short = name.slice(0, 2).join('\n') + (name.length > 2 ? '…' : '');
  [['Client', short], ['Signed', about.date], ['Status', about.status]].forEach(([a, b], i) => {
    const x = M + [0, 214, 340][i];
    doc.font('r').fontSize(9).fillColor('#A9B0C8').text(a, x, 202, { lineBreak: false });
    doc.font('b').fontSize(10.5).fillColor('#FFFFFF').text(b, x, 217, { lineBreak: false, width: 200 });
  });
  y = 290;

  const body = parse(html.replace(/^[\s\S]*?<\/h2>/, ''));
  let title = '';
  for (const n of body.kids) {
    if (typeof n === 'string') continue;
    if (n.tag === 'h3') {
      title = flat(n);
      if (/^Schedule A/.test(title)) page(); else { y += 8; room(/^Signatures/.test(title) ? 200 : 70); }
      const lines = wrap([{ t: title, b: true }], BODY, 14);
      lines.forEach((l) => { draw(l, M, y, 14, NAVY); y += 20; });
      y += 5;
    } else if (n.tag === 'p') text(runs(n), M, BODY);
    else if (n.tag === 'ol' || n.tag === 'ul') {
      const list = (l: Node, x: number) => l.kids.filter((k): k is Node => typeof k !== 'string' && k.tag === 'li').forEach((li, i) => {
        const inner = li.kids.filter((k): k is Node => typeof k !== 'string' && (k.tag === 'ul' || k.tag === 'ol'));
        text(runs({ ...li, kids: li.kids.filter((k) => !inner.includes(k as Node)) }), x + 22, M + BODY - x - 22, 9.5, 5, NAVY, l.tag === 'ol' ? `${i + 1}.` : '•');
        inner.forEach((k) => list(k, x + 22));
      });
      list(n, M); y += 4;
    } else if (n.tag === 'table') { if (title === 'Signatures') signatures(n); else table(n); }
    else if (n.tag === 'hr') { title = 'record'; }
  }

  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    if (i) { doc.image(LOGO, M, 28, { height: 15 }); doc.font('r').fontSize(8).fillColor(MUTE).text('Marketing services agreement', M, 32, { width: BODY, align: 'right' }); }
    doc.moveTo(M, H - 48).lineTo(M + BODY, H - 48).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.font('r').fontSize(8).fillColor(MUTE).text('Victory Sync LLC, 11 Brookside Road, Millstone Township, NJ 08510', M, H - 38, { lineBreak: false }).text(`Page ${i + 1} of ${pages}`, M, H - 38, { width: BODY, align: 'right' });
  }
  doc.end();
  return done;
}
