import { MONTH_NAMES } from './constants';
import { getDaysInMonth, getWochentag, toDateKey, formatDate, formatDecimal } from './dateUtils';
import { calcArbeitszeit, calcTotals, shiftPauseSum } from './calculator';
import type { MonthData } from './types';

const num = (v: number) => formatDecimal(v).replace(',', '.');

/** iPhone/iPad (inkl. iPadOS, das sich als Mac meldet) */
export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Baut die Monatsliste als PDF (A4 hoch) und gibt sie als Blob zurück. */
export async function buildPdf(data: MonthData, workerName: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

  const days = getDaysInMonth(data.year, data.month);
  const totals = calcTotals(data);
  const monthName = MONTH_NAMES[data.month - 1];

  const left = 12;
  const cols = [20, 8, 13, 13, 66, 14, 14, 14, 12, 12]; // = 186 mm
  const width = cols.reduce((a, b) => a + b, 0);
  const right = left + width;
  const xs: number[] = [left];
  for (const w of cols) xs.push(xs[xs.length - 1] + w);

  // ---- Kopf ----
  doc.setTextColor(0);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text('Arbeitszeiterfassung', left, 18);
  doc.setFont('helvetica', 'normal');
  doc.text(monthName, left, 23);
  doc.text(`Name: ${workerName}`, left, 30);
  doc.text(String(data.year), right, 18, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('IBO TRAFFIC', right, 25, { align: 'right' });

  // ---- Tabellenkopf (Spaltentitel um 45° gedreht) ----
  const headTop = 36;
  const headH = 22;
  const headBottom = headTop + headH;
  doc.setLineWidth(0.4);
  doc.line(left, headTop, right, headTop);
  doc.setFontSize(8);
  const rotated: Record<number, string> = {
    2: 'Beginn', 3: 'Ende', 5: 'Arbeitszeit', 6: 'So + Feiertag', 7: 'Übernachtung', 8: 'Pause', 9: 'Spesen',
  };
  doc.setFont('helvetica', 'bold');
  doc.text('Datum', xs[0] + 1, headBottom - 1.5);
  doc.text('Arbeitsort', xs[4] + cols[4] / 2, headBottom - 1.5, { align: 'center' });
  for (const [i, label] of Object.entries(rotated)) {
    doc.text(label, xs[Number(i)] + 3, headBottom - 1.5, { angle: 45 });
  }

  // ---- Zeilen ----
  const lineCounts = days.map(d => Math.max(1, data.entries[toDateKey(d)]?.shifts.length ?? 0));
  const totalLines = lineCounts.reduce((a, b) => a + b, 0);
  const footerH = 7 + 9;
  const available = 285 - headBottom - footerH;
  const lineH = Math.min(6.2, available / totalLines);
  doc.setFontSize(8.5);

  let y = headBottom;
  doc.setLineWidth(0.4);
  doc.line(left, y, right, y);

  days.forEach((day, idx) => {
    const entry = data.entries[toDateKey(day)];
    const shifts = entry?.shifts ?? [];
    const h = lineCounts[idx] * lineH;
    const wt = getWochentag(day);
    const isSpecial = entry?.arbeitsort === 'Frei' || entry?.arbeitsort === 'Feiertag' || entry?.arbeitsort === 'Urlaub';
    const az = calcArbeitszeit(entry);
    const pause = shiftPauseSum(shifts);
    const base = y + lineH - 1.7;

    doc.setFont('helvetica', 'normal');
    doc.text(formatDate(day), xs[0] + 1, base);
    doc.setFont('helvetica', 'bold');
    doc.text(wt, xs[1] + 1, base);
    doc.setFont('helvetica', 'normal');

    shifts.forEach((s, i) => {
      const by = base + i * lineH;
      doc.text(s.beginn, xs[2] + cols[2] - 1.5, by, { align: 'right' });
      doc.text(s.ende, xs[3] + cols[3] - 1.5, by, { align: 'right' });
      if (!isSpecial) doc.text(s.arbeitsort, xs[4] + 1, by);
    });
    if (isSpecial && entry) doc.text(entry.arbeitsort, xs[4] + 1, base);

    const center = (i: number) => xs[i] + cols[i] / 2;
    if (az > 0) doc.text(num(az), center(5), base, { align: 'center' });
    if (entry?.soFeiertag) doc.text('X', center(6), base, { align: 'center' });
    if (entry?.uebernachtung) doc.text('X', center(7), base, { align: 'center' });
    if (pause) doc.text(String(pause), center(8), base, { align: 'center' });
    if (entry?.spesen) doc.text(String(entry.spesen), center(9), base, { align: 'center' });

    y += h;
    doc.setLineWidth(0.15);
    doc.line(left, y, right, y);
  });

  // ---- Summen (groß) ----
  const sumTop = y;
  const sumH = 7;
  doc.setLineWidth(0.5);
  doc.line(left, sumTop, right, sumTop);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  const sb = sumTop + sumH - 2;
  const center = (i: number) => xs[i] + cols[i] / 2;
  doc.text('Stunden', xs[4] - 2, sb, { align: 'right' });
  doc.text(num(totals.arbeitszeitSum) || '0', center(5), sb, { align: 'center' });
  if (totals.soFeiertageCount) doc.text(String(totals.soFeiertageCount), center(6), sb, { align: 'center' });
  if (totals.uebernachtungCount) doc.text(String(totals.uebernachtungCount), center(7), sb, { align: 'center' });
  if (totals.pauseSum) doc.text(String(totals.pauseSum), center(8), sb, { align: 'center' });
  if (totals.spesenSum) doc.text(String(totals.spesenSum), center(9), sb, { align: 'center' });

  const gesTop = sumTop + sumH;
  const gesH = 9;
  doc.setLineWidth(0.4);
  doc.line(left, gesTop, right, gesTop);
  doc.setFontSize(14);
  doc.text(`Gesamt Stunden (Arbeitszeit − Pause): ${num(totals.gesamtStunden) || '0'}`.replace('−', '-'), right - 2, gesTop + gesH - 2.5, { align: 'right' });
  const gesBottom = gesTop + gesH;
  doc.line(left, gesBottom, right, gesBottom);

  // ---- Rahmen / senkrechte Linien ----
  doc.setLineWidth(0.2);
  for (const x of xs) doc.line(x, headTop, x, sumTop + sumH);
  doc.setLineWidth(0.4);
  doc.line(left, headTop, left, gesBottom);
  doc.line(right, headTop, right, gesBottom);

  return doc.output('blob');
}

/**
 * Erzeugt das PDF und gibt es aus. Auf iPhone/iPad (wo window.print() in der
 * Home-Bildschirm-App nichts tut) über das Teilen-Menü, sonst als Download.
 */
export async function exportPdf(data: MonthData, workerName: string): Promise<void> {
  const blob = await buildPdf(data, workerName);
  const fileName = `Arbeitszeit_${MONTH_NAMES[data.month - 1]}_${data.year}.pdf`;
  const file = new File([blob], fileName, { type: 'application/pdf' });

  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return;
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return; // abgebrochen
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
