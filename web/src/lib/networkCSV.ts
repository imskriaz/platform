export interface NetworkCSVRow {
  name: string;
  domain: string;
  path: string;
  siteCount: number;
  memberCount: number;
}

const headers = ['Network Title', 'Domain', 'Path', 'Sites', 'Members'];

export function buildNetworkCSV(rows: NetworkCSVRow[]): string {
  return buildCSV(
    headers,
    rows.map((row) => [row.name, row.domain, row.path, row.siteCount, row.memberCount]),
  );
}
import { buildCSV } from '@platform/ui/csv';
