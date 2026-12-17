import type { Buffer } from "node:buffer";

export type SvgPosterCollectionSpecification = {
  title: string;
  subtitle: string;
  posters: Array<{
    slug: string;
    title: string;
    caption: string;
    shape: "blob" | "cloud" | "star" | "flower" | "mushroom" | "jelly" | "capsule" | "ghost";
    background: string;
    body: string;
    accent: string;
    mood: string;
  }>;
};

export function createSvgPosterCollectionZip(input: unknown): {
  filename: string;
  media_type: "application/zip";
  bytes: Buffer;
  sha256: string;
  verification: {
    valid: true;
    archive_entries: number;
    poster_count: number;
    poster_dimensions: string;
    checks: string[];
  };
};
