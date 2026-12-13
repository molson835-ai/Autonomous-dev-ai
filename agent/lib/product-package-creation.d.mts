export type ProductPackageRequest = (
  path: string,
  init?: { method?: "GET" | "POST"; body?: unknown },
) => Promise<unknown>;

export type GeneratedInventoryWorkbook = {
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

export type ProductPackageCreationResult =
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

export function createAndVerifyXlsxProductPackage(input: {
  package: Record<string, unknown>;
  idempotencyKey: string;
  request: ProductPackageRequest;
  generate?: (specification: Record<string, unknown>) => Promise<GeneratedInventoryWorkbook>;
}): Promise<ProductPackageCreationResult>;
