import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useStore } from './store';
import { chooseDialog, toast } from './components/Dialog';
import { ReportView } from './components/ExportReport';

export type ExportFormat = 'pdf' | 'png';

let busy = false;

function stageScenarios() {
  const s = useStore.getState();
  const byId = new Map(s.scenarios.map((x) => [x.id, x]));
  return s.analysis.slots.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
}

function fileBase() {
  const s = useStore.getState();
  const p = s.projects.find((x) => x.id === s.currentProjectId);
  const slug = (p?.name ?? 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  return `edi-${slug}-analysis-${new Date().toISOString().slice(0, 10)}`;
}

function download(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Mount the report off-screen, wait for fonts and flag images, run `fn`, then unmount. */
async function withReport<T>(fn: (node: HTMLElement) => Promise<T>): Promise<T> {
  const host = document.createElement('div');
  host.className = 'report-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(createElement(ReportView, { scenarios: stageScenarios() })));
    await document.fonts.ready;
    await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)));
    return await fn(host.firstElementChild as HTMLElement);
  } finally {
    root.unmount();
    host.remove();
  }
}

const RATIO = 2;

/** Export the Analysis stage (in stage order) as a branded PNG or PDF download. */
export async function exportAnalysis(format: ExportFormat) {
  if (busy) return;
  if (stageScenarios().length === 0) {
    toast('Add scenarios to the Analysis stage to export');
    return;
  }
  busy = true;
  toast(`Preparing ${format.toUpperCase()}…`);
  try {
    const { toCanvas } = await import('html-to-image');
    const opts = { pixelRatio: RATIO, backgroundColor: '#ffffff', cacheBust: false };
    await withReport(async (node) => {
      if (format === 'png') {
        const canvas = await toCanvas(node, opts);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        if (!blob) throw new Error('Could not encode the image');
        const url = URL.createObjectURL(blob);
        download(url, fileBase() + '.png');
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return;
      }

      // PDF: rasterise the header, each row of scenario cards and the footer separately, then
      // lay them onto A4 landscape pages so no card is ever cut across a page break.
      const { jsPDF } = await import('jspdf');
      const part = (sel: string) => [...node.querySelectorAll<HTMLElement>(`[data-part="${sel}"]`)];
      const shots = async (els: HTMLElement[]) => {
        const out: HTMLCanvasElement[] = [];
        for (const el of els) out.push(await toCanvas(el, { ...opts, width: el.offsetWidth, height: el.offsetHeight }));
        return out;
      };
      const [head] = await shots(part('head'));
      const rows = await shots(part('row'));
      const [foot] = await shots(part('foot'));

      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
      const W = pdf.internal.pageSize.getWidth();
      const H = pdf.internal.pageSize.getHeight();
      const M = 8;
      const cw = W - 2 * M;
      const hOf = (c: HTMLCanvasElement) => (c.height / c.width) * cw;
      const footH = hOf(foot);
      const bottom = H - M - footH - 3;
      let y = M;
      const put = (c: HTMLCanvasElement, at: number, maxH = Infinity) => {
        let w = cw, h = hOf(c);
        if (h > maxH) { w = (cw * maxH) / h; h = maxH; } // a very tall row: shrink to fit the page
        pdf.addImage(c.toDataURL('image/png'), 'PNG', M + (cw - w) / 2, at, w, h, undefined, 'FAST');
        return h;
      };
      y += put(head, y) + 2;
      for (const r of rows) {
        if (y + Math.min(hOf(r), bottom - M) > bottom && y > M + 1) {
          pdf.addPage();
          y = M;
        }
        y += put(r, y, bottom - y) + 2;
      }
      const pages = pdf.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        pdf.setPage(i);
        put(foot, H - M - footH);
        if (pages > 1) {
          pdf.setFontSize(8);
          pdf.setTextColor(140);
          pdf.text(`${i} / ${pages}`, W - M, H - 3, { align: 'right' });
        }
      }
      const s = useStore.getState();
      pdf.setProperties({
        title: `${s.projects.find((p) => p.id === s.currentProjectId)?.name ?? 'EDI'} — analysis`,
        creator: 'EDI — Equivalent Disposable Income Group',
      });
      pdf.save(fileBase() + '.pdf');
    });
    toast(`Exported ${format.toUpperCase()}`);
  } catch (e) {
    console.error(e);
    toast(`Couldn’t export ${format.toUpperCase()}: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    busy = false;
  }
}

/** ☰ → Export as…: pick PDF or PNG. */
export async function askExportReport() {
  if (stageScenarios().length === 0) {
    toast('Add scenarios to the Analysis stage to export');
    return;
  }
  const v = await chooseDialog({
    title: 'Export as…',
    message: 'A branded summary of the scenarios on the Analysis stage, in their stage order.',
    buttons: [
      { label: 'Cancel', value: 'cancel', tone: 'plain' },
      { label: 'as PNG', value: 'png', tone: 'plain' },
      { label: 'as PDF', value: 'pdf', tone: 'primary', focus: true },
    ],
  });
  if (v === 'pdf' || v === 'png') await exportAnalysis(v);
}
