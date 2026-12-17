import type { SvgPosterCollectionSpecification } from "./svg-poster-collection-generator.mjs";
import type { createSvgPosterCollectionZip } from "./svg-poster-collection-generator.mjs";

export function buildSvgPosterCollectionPackage(input: {
  packageId: string;
  productId: string;
  createdAt: string;
  specification: SvgPosterCollectionSpecification;
}): Record<string, unknown>;

export function createAndVerifySvgPosterCollectionPackage(input: {
  package: Record<string, unknown>;
  idempotencyKey: string;
  request: (path: string, init?: Record<string, unknown>) => Promise<any>;
  generate?: typeof createSvgPosterCollectionZip;
}): Promise<Record<string, unknown>>;
