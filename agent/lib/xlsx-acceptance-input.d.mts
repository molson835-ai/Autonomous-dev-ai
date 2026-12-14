export type XlsxAcceptanceScalar = string | number | boolean | null;
export type XlsxAcceptanceRecord = Record<string, XlsxAcceptanceScalar>;
export type XlsxAcceptanceSpecification = {
  title: string;
  expectedRecords: XlsxAcceptanceRecord[];
  countedRecords: XlsxAcceptanceRecord[];
  expectedIdentifierField: string;
  countedIdentifierField: string;
  comparisons: Array<{
    name: string;
    expectedField: string;
    countedField: string;
    kind: "quantity" | "cost";
  }>;
};
export type XlsxAcceptanceInputIssue = {
  path: string;
  code: string;
  message: string;
};
export type XlsxAcceptanceInputResult =
  | { ok: true; specification: XlsxAcceptanceSpecification }
  | { ok: false; error: "invalid_xlsx_specification"; details: XlsxAcceptanceInputIssue[] };
export function parseXlsxAcceptanceSpecification(value: unknown): XlsxAcceptanceInputResult;
