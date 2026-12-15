export type GeneralXlsxSpecification = {
  title: string;
  description?: string;
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
};

export type GeneralXlsxWorkbook = {
  bytes: Buffer;
  filename: string;
  media_type: string;
  sha256: string;
  verification: {
    valid: boolean;
    errors?: string[];
    sheet_names: string[];
  };
};

export type ProductPackageRequest = (
  path: string,
  init?: { method?: "GET" | "POST"; body?: unknown },
) => Promise<unknown>;

export type GeneralXlsxProductPackageResult =
  | {
      ok: true;
      package: Record<string, unknown>;
      metadata: Record<string, unknown>;
      readiness: Record<string, unknown>;
      generation: Record<string, unknown>;
      persistence: Record<string, unknown>;
    }
  | {
      ok: false;
      error: string;
      details?: string[];
    };

export function buildGeneralXlsxProductPackage(input: {
  packageId: string;
  productId: string;
  createdAt: string;
  specification: GeneralXlsxSpecification;
}): Record<string, unknown>;

export function createAndVerifyGeneralXlsxProductPackage(input: {
  package: Record<string, unknown>;
  idempotencyKey: string;
  request: ProductPackageRequest;
  generate?: (specification: GeneralXlsxSpecification) => Promise<GeneralXlsxWorkbook>;
}): Promise<GeneralXlsxProductPackageResult>;
