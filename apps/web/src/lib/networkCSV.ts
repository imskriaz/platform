export interface NetworkCSVRow {
  name: string;
  domain: string;
  path: string;
  siteCount: number;
  memberCount: number;
}

const headers = ['Network Title', 'Domain', 'Path', 'Sites', 'Members'];

export function buildNetworkCSV(rows: NetworkCSVRow[]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(
      [row.name, row.domain, row.path, row.siteCount, row.memberCount]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
