import { API_URL, ApiError, apiErrorText, notifySessionExpired, requestSignal , authorizationHeaders} from './api-client';

export async function workspaceApi<T>(
  path: string,
  token: string | null,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  for (const [key, value] of Object.entries(authorizationHeaders(token))) headers.set(key, value);
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
    signal: requestSignal(options.signal),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired(token);
    throw new ApiError(apiErrorText(body.detail || body.message, `Request failed (${response.status}). Please try again.`), response.status, body);
  }
  return body as T;
}

export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const cell = (value: unknown) => {
    let text =
      value == null
        ? ""
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
    if (/^[\s]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [
    columns.map(cell).join(","),
    ...rows.map((row) => columns.map((key) => cell(row[key])).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ReportPdfBranding {
  institutionName?: string;
  title?: string;
  footer?: string;
}

export async function downloadReportPdf(
  rows: Record<string, unknown>[],
  heading = "Attendance report",
  branding?: ReportPdfBranding,
) {
  if (!rows.length && !branding) return;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const document = new jsPDF({ orientation: "landscape" });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  let startY = 32;
  if (branding) {
    document.setFillColor(13, 61, 52);
    document.rect(pageWidth - 76, 0, 76, 31, 'F');
    document.setFillColor(0, 149, 116);
    document.triangle(pageWidth - 95, 0, pageWidth - 76, 0, pageWidth - 76, 31, 'F');
    document.setFontSize(8); document.setTextColor(255);
    document.text('Lernova Attendsheets', pageWidth - 12, 17, { align: 'right' });
    let hasLogo = false;
    try {
      const response = await fetch('/logo.png');
      if (response.ok) {
        const blob = await response.blob();
        const logo = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Unable to read logo'));
          reader.onerror = () => reject(new Error('Unable to read logo'));
          reader.readAsDataURL(blob);
        });
        document.addImage(logo, 'PNG', 14, 12, 12, 12);
        hasLogo = true;
      }
    } catch { /* A missing optional logo must not prevent attendance export. */ }
    document.setFontSize(13); document.setTextColor(18, 60, 50);
    const institution = document.splitTextToSize((branding.institutionName || 'Lernova Attendsheets').slice(0, 160), pageWidth - 140);
    document.text(institution.slice(0, 2), hasLogo ? 31 : 14, 19);
    document.setFontSize(18); document.setTextColor(15, 28, 40);
    const title = document.splitTextToSize((branding.title?.trim() || heading).slice(0, 160), pageWidth - 30);
    document.text(title.slice(0, 2), pageWidth / 2, 42, { align: 'center' });
    document.setFontSize(8); document.setTextColor(100);
    document.text(`Generated ${new Date().toISOString().slice(0, 10)}`, pageWidth / 2, title.length > 1 ? 56 : 50, { align: 'center' });
    startY = title.length > 1 ? 64 : 58;
  } else {
    document.setFontSize(18); document.setTextColor(18, 60, 50);
    document.text(`Lernova · ${heading}`, 14, 18);
    document.setFontSize(9); document.setTextColor(100);
    document.text(`Generated ${new Date().toISOString().slice(0, 10)}`, 14, 25);
  }
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(key => key !== 'id');
  if (rows.length) {
    autoTable(document, {
      startY,
      margin: { top: 15, bottom: branding?.footer ? 25 : 15 },
      head: [keys.map(key => key.replace(/_/g, ' '))],
      body: rows.map(row => keys.map(key => row[key] == null ? '—' : String(row[key]))),
      headStyles: { fillColor: [0, 139, 112] },
      styles: { fontSize: 8, cellPadding: 3 },
      alternateRowStyles: { fillColor: [246, 249, 247] },
    });
  } else {
    document.setDrawColor(220, 232, 225); document.setFillColor(247, 251, 248);
    document.roundedRect(14, startY, pageWidth - 28, 33, 2, 2, 'FD');
    document.setTextColor(100); document.setFontSize(10);
    document.text('Layout preview — no attendance records included.', pageWidth / 2, startY + 14, { align: 'center' });
    document.setFontSize(8);
    document.text('Generate a report from Reports to export your actual attendance records.', pageWidth / 2, startY + 23, { align: 'center' });
  }
  if (branding) {
    const count = document.getNumberOfPages();
    for (let page = 1; page <= count; page++) {
      document.setPage(page); document.setDrawColor(220, 230, 225);
      document.line(14, pageHeight - 22, pageWidth - 14, pageHeight - 22);
      document.setFontSize(7); document.setTextColor(100);
      const footer = document.splitTextToSize((branding.footer?.trim() || branding.institutionName || 'Lernova Attendsheets').slice(0, 300), pageWidth - 65);
      document.text(footer.slice(0, 3), 14, pageHeight - 17);
      document.text(`${page} / ${count}`, pageWidth - 14, pageHeight - 17, { align: 'right' });
    }
  }
  document.save(rows.length ? 'lernova-attendance-report.pdf' : 'lernova-report-layout-preview.pdf');
}
