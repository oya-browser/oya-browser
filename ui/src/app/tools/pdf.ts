/** Build a searchable local PDF on demand. No HTML, remote fonts, URLs or image data enter the document. */
import type { Content, TableCell } from 'pdfmake/interfaces';
import { PAPER } from './constants';
import type { Group } from './report';
/** Soft wrap long browser strings without discarding Unicode characters or changing the JSON file. */
function wrap(value: string) {
  return Array.from(value)
    .map((c, i) => (i && i % PAPER.wrap === 0 ? '\u200b' + c : c))
    .join('');
}
/** Attach group names to every row so a page break never loses the test name. */
function rows(group: Group): TableCell[][] {
  return group.rows.map((row) => [
    { text: group.tool.title },
    { text: row.label, bold: true },
    { text: wrap(row.value ?? 'Unavailable') },
  ]);
}
/** Keep numeric sample data available in the printed report as text. */
function trace(group: Group): TableCell[][] {
  const samples = group.result?.trace;
  if (!samples) return [];
  const text = samples.map((v) => Number(v.toFixed(PAPER.trace))).join(' · ');
  return [[group.tool.title, 'Samples in ms', text]];
}
/** Repeat column headings, including when a long user agent moves a row to a new page. */
function table(groups: Group[]): Content {
  const header = ['Test', 'Reading', 'This browser'].map((text) => ({ text, bold: true }));
  const widths = [PAPER.column, PAPER.label, '*'];
  const body = [header, ...groups.flatMap((group) => [...rows(group), ...trace(group)])];
  return { table: { widths, body, headerRows: 1, dontBreakRows: true }, layout: 'lightHorizontalLines' };
}
/** A portable report only ever contains the full current run, never values from a file. */
function documentBody(groups: Group[]): Content[] {
  return [
    { text: 'OYA   /   BROWSER PROFILE LAB', bold: true, fontSize: PAPER.heading },
    {
      text: 'Current report   /   ' + (groups.length === 1 ? '1 local test' : groups.length + ' local tests'),
      margin: [0, PAPER.bottom, 0, PAPER.top],
    },
    table(groups),
  ];
}
/** Local fonts support document text and common multilingual browser values. */
export async function renderPdf(groups: Group[]) {
  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  pdf.addVirtualFileSystem(fonts);
  return pdf.createPdf(definition(groups)).getBlob();
}
/** Use a print-friendly monochrome document with no dependence on the active browser theme. */
function definition(groups: Group[]) {
  return { pageMargins: PAPER.margin, defaultStyle: { fontSize: PAPER.font }, content: documentBody(groups), footer };
}
/** Place page numbers inside the footer margin of each physical page. */
function footer(p: number, count: number): Content {
  return { text: 'Oya Browser   /   ' + p + ' of ' + count, alignment: 'center', fontSize: PAPER.footer };
}
