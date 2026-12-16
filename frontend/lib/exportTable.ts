import { strToU8, zipSync } from "fflate";
import { localDay } from "@/lib/grid";

// Saves a table as an Excel file or a PDF. The rows are what the page shows, so a filtered and sorted
// table exports as filtered and sorted. The PDF library is loaded only when someone asks for a PDF.

export interface ExportInput {
  title: string; // the heading on the PDF and the sheet name
  rows: string[][]; // the first row is the header
  notes: string[]; // short lines such as the filters that were on
}

export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Some browsers cancel the download if the address is revoked at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";

const escapeXml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// A character that cannot appear in XML text would make Excel refuse the file.
const clean = (t: string) => escapeXml(t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ""));
// Column letter for a zero-based index (0 is A, 26 is AA).
const letter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
// Excel sheet names cannot hold these characters or be longer than 31.
const sheetName = (t: string) => t.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1";

// Cell styles (see STYLES_XML): 0 normal, 1 header (bold, light blue).
function sheetXml(rows: string[][]): string {
  const widths = rows[0].map((_, c) => {
    const longest = Math.max(...rows.map((r) => (r[c] ?? "").length));
    return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(50, Math.max(12, longest + 2))}" customWidth="1"/>`;
  });
  const body = rows
    .map((row, r) => {
      const cells = row.map((text, c) => `<c r="${letter(c)}${r + 1}" s="${r === 0 ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${clean(text)}</t></is></c>`).join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  const last = `${letter(rows[0].length - 1)}${rows.length}`;
  return (
    `${XML}<worksheet xmlns="${MAIN_NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${widths.join("")}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`
  );
}

const STYLES_XML =
  `${XML}<styleSheet xmlns="${MAIN_NS}">` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE5F3"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  "</cellXfs></styleSheet>";

// An .xlsx file is a zip of a few XML files. This writes the smallest valid workbook: one sheet of text,
// a frozen header row, and filter arrows on the header.
export function tableXlsx(input: ExportInput): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        "</Types>",
    ),
    "_rels/.rels": strToU8(`${XML}<Relationships xmlns="${PKG_REL_NS}"><Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${XML}<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="${clean(sheetName(input.title))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${XML}<Relationships xmlns="${PKG_REL_NS}">` +
        `<Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(STYLES_XML),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml(input.rows)),
  });
}

export function downloadXlsx(input: ExportInput, filename: string) {
  downloadFile(new Blob([tableXlsx(input) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
}

// A landscape A4 PDF: a title, the filters that were on, and the same table as the page.
export async function tablePdf(input: ExportInput) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(input.title, 40, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(93, 104, 120);
  // A long note (many filters) wraps to the page width instead of running off it.
  const wide = doc.internal.pageSize.getWidth() - 80;
  const lines = [`Created on ${localDay(new Date())}. ${input.rows.length - 1} rows.`, ...input.notes].flatMap((l) => doc.splitTextToSize(l, wide) as string[]);
  lines.forEach((line, i) => doc.text(line, 40, 58 + i * 12));
  autoTable(doc, {
    startY: 62 + lines.length * 12,
    head: [input.rows[0]],
    body: input.rows.slice(1),
    styles: { fontSize: 9, cellPadding: 6, overflow: "linebreak", textColor: [22, 32, 46] },
    headStyles: { fillColor: [15, 42, 82], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 246, 249] },
    margin: { left: 40, right: 40 },
  });
  return doc;
}

export async function downloadPdf(input: ExportInput, filename: string) {
  (await tablePdf(input)).save(filename);
}
