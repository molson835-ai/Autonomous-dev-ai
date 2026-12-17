import { createHash } from "node:crypto";

const MEDIA_TYPE = "application/zip";
const FILENAME = "original-kids-poster-collection.zip";
const MAX_ZIP_BYTES = 8 * 1024 * 1024;
const SHAPES = new Set(["blob", "cloud", "star", "flower", "mushroom", "jelly", "capsule", "ghost"]);
const HEX = /^#[0-9a-f]{6}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function cleanText(value, max, field) {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new TypeError(field + " must be a non-empty safe string of at most " + max + " characters.");
  }
  return value.trim();
}
function escapeXml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}
function validateColor(value, field) {
  if (typeof value !== "string" || !HEX.test(value)) throw new TypeError(field + " must be a six-digit hex color.");
  return value.toUpperCase();
}
function validateSpecification(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !["title", "subtitle", "posters"].includes(key))) {
    throw new TypeError("Only title, subtitle, and posters are supported.");
  }
  const title = cleanText(input.title, 100, "title");
  const subtitle = cleanText(input.subtitle, 160, "subtitle");
  if (!Array.isArray(input.posters) || input.posters.length < 5 || input.posters.length > 8) {
    throw new TypeError("posters must contain 5–8 original poster designs.");
  }
  const slugs = new Set();
  const posters = input.posters.map((poster, index) => {
    if (!poster || typeof poster !== "object" || Array.isArray(poster) ||
        Object.keys(poster).some(key => !["slug", "title", "caption", "shape", "background", "body", "accent", "mood"].includes(key))) {
      throw new TypeError("Poster " + (index + 1) + " contains unsupported fields.");
    }
    const slug = cleanText(poster.slug, 48, "poster.slug").toLowerCase();
    if (!SLUG.test(slug) || slugs.has(slug)) throw new TypeError("Poster slugs must be unique lowercase hyphenated names.");
    slugs.add(slug);
    const shape = cleanText(poster.shape, 16, "poster.shape").toLowerCase();
    if (!SHAPES.has(shape)) throw new TypeError("Poster shape is not supported.");
    return {
      slug,
      title: cleanText(poster.title, 80, "poster.title"),
      caption: cleanText(poster.caption, 120, "poster.caption"),
      shape,
      background: validateColor(poster.background, "poster.background"),
      body: validateColor(poster.body, "poster.body"),
      accent: validateColor(poster.accent, "poster.accent"),
      mood: cleanText(poster.mood, 40, "poster.mood"),
    };
  });
  return { title, subtitle, posters };
}

function shapeMarkup(shape, body, accent) {
  const paths = {
    blob: '<path d="M0-250 C95-330 245-245 252-95 C320 50 205 255 25 250 C-155 280-285 135-235-35 C-245-175-125-280 0-250Z"/>',
    cloud: '<path d="M-245 85 C-300-25-205-155-95-140 C-50-285 145-285 185-135 C330-115 330 70 220 110 C165 225-45 230-95 145 C-175 205-260 165-245 85Z"/>',
    star: '<path d="M0-285 L72-95 270-80 120 48 170 250 0 140-170 250-120 48-270-80-72-95Z"/>',
    flower: '<path d="M0-95 C-125-330-285-180-155-40 C-365 40-230 245-45 135 C-35 355 185 315 145 115 C355 195 390-35 165-75 C260-280 45-335 0-95Z"/>',
    mushroom: '<path d="M-270-60 C-265-270-80-335 0-335 C95-335 270-265 275-60 C190-5 95 5 0 5 C-105 5-205-10-270-60Z M-120 0 L120 0 L100 250 Q0 295-100 250Z"/>',
    jelly: '<path d="M-250-80 C-250-300 250-300 250-80 C250 25 155 100 65 105 L110 260 M-65 105 L-100 260 M0 105 L0 275 M-170 60 L-210 235 M170 60 L210 235"/>',
    capsule: '<rect x="-205" y="-290" width="410" height="580" rx="205"/>',
    ghost: '<path d="M-220 245 L-220-80 C-220-360 220-360 220-80 L220 245 L125 190 L45 250 L-40 190 L-130 250Z"/>',
  };
  if (shape === "jelly") return '<g fill="none" stroke="' + body + '" stroke-width="86" stroke-linecap="round" stroke-linejoin="round">' + paths[shape] + '</g><path d="M-250-80 C-250-300 250-300 250-80 C250 25 155 100 65 105 L110 260 M-65 105 L-100 260 M0 105 L0 275 M-170 60 L-210 235" fill="none" stroke="' + accent + '" stroke-width="22" stroke-linecap="round"/>';
  if (shape === "mushroom") return '<g fill="' + body + '">' + paths[shape] + '</g><path d="M-270-60 C-265-270-80-335 0-335 C95-335 270-265 275-60 C190-5 95 5 0 5 C-105 5-205-10-270-60Z" fill="' + accent + '" opacity=".65"/>';
  return '<g fill="' + body + '" stroke="' + accent + '" stroke-width="16" stroke-linejoin="round">' + paths[shape] + '</g>';
}

function posterSvg(poster, collectionTitle) {
  const title = escapeXml(poster.title), caption = escapeXml(poster.caption);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="18in" height="24in" viewBox="0 0 1200 1600" role="img" aria-labelledby="title desc">
<title id="title">${title}</title><desc id="desc">${caption} A playful original character in a ${escapeXml(poster.mood)} mood.</desc>
<rect width="1200" height="1600" fill="${poster.background}"/>
<circle cx="145" cy="165" r="58" fill="${poster.accent}" opacity=".24"/><circle cx="1045" cy="275" r="88" fill="${poster.body}" opacity=".13"/>
<path d="M105 1320 Q600 1220 1095 1320" fill="none" stroke="${poster.accent}" stroke-width="10" opacity=".3"/>
<g transform="translate(600 760) scale(1.25)">${shapeMarkup(poster.shape, poster.body, poster.accent)}
<ellipse cx="-78" cy="-12" rx="22" ry="30" fill="#26324A"/><ellipse cx="78" cy="-12" rx="22" ry="30" fill="#26324A"/>
<circle cx="-145" cy="62" r="35" fill="#F38FA5" opacity=".8"/><circle cx="145" cy="62" r="35" fill="#F38FA5" opacity=".8"/>
<path d="M-36 90 Q0 122 36 90" fill="none" stroke="#26324A" stroke-width="13" stroke-linecap="round"/>
<path d="M-235-210 l-30-42 M230-200 l32-48" stroke="${poster.accent}" stroke-width="18" stroke-linecap="round"/>
<path d="M-310 190 q-45 45-70 5 M310 190 q45 45 70 5" fill="none" stroke="${poster.accent}" stroke-width="20" stroke-linecap="round"/>
</g>
<g fill="${poster.accent}" opacity=".9"><path d="M220 430 l18 42 42 18-42 18-18 42-18-42-42-18 42-18Z"/><path d="M970 930 l14 32 32 14-32 14-14 32-14-32-32-14 32-14Z"/></g>
<text x="600" y="1330" text-anchor="middle" font-family="Arial,sans-serif" font-size="72" font-weight="700" fill="#26324A">${title}</text>
<text x="600" y="1410" text-anchor="middle" font-family="Arial,sans-serif" font-size="34" fill="#26324A" opacity=".82">${caption}</text>
<text x="600" y="1510" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" letter-spacing="5" fill="#26324A" opacity=".55">${escapeXml(collectionTitle.toUpperCase())}</text>
</svg>`;
}

function previewSvg(spec) {
  const cards = spec.posters.map((poster, index) => {
    const col = index % 3, row = Math.floor(index / 3), x = 70 + col * 370, y = 160 + row * 475;
    return `<g transform="translate(${x} ${y})"><rect width="310" height="410" rx="20" fill="${poster.background}"/><g transform="translate(155 175) scale(.48)">${shapeMarkup(poster.shape, poster.body, poster.accent)}<ellipse cx="-78" cy="-12" rx="22" ry="30" fill="#26324A"/><ellipse cx="78" cy="-12" rx="22" ry="30" fill="#26324A"/><circle cx="-145" cy="62" r="35" fill="#F38FA5"/><circle cx="145" cy="62" r="35" fill="#F38FA5"/><path d="M-36 90 Q0 122 36 90" fill="none" stroke="#26324A" stroke-width="13" stroke-linecap="round"/></g><text x="155" y="335" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" font-weight="700" fill="#26324A">${escapeXml(poster.title)}</text><text x="155" y="372" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" fill="#26324A">${escapeXml(poster.caption)}</text></g>`;
  }).join("");
  const height = 650 + Math.ceil(spec.posters.length / 3) * 475;
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}"><rect width="1200" height="${height}" fill="#F8F4ED"/><text x="600" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="44" font-weight="700" fill="#26324A">${escapeXml(spec.title)}</text><text x="600" y="118" text-anchor="middle" font-family="Arial,sans-serif" font-size="22" fill="#526079">${escapeXml(spec.subtitle)}</text>${cards}</svg>`;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipStored(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8"), data = Buffer.from(entry.data, "utf8"), crc = crc32(data);
    const lh = Buffer.alloc(30 + name.length);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28); name.copy(lh, 30);
    local.push(lh, data);
    const ch = Buffer.alloc(46 + name.length);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42); name.copy(ch, 46);
    central.push(ch); offset += lh.length + data.length;
  }
  const centralBytes = Buffer.concat(central), centralOffset = offset;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12); end.writeUInt32LE(centralOffset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...local, centralBytes, end]);
}
function inspectZip(bytes) {
  const names = [], contents = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
    const method = bytes.readUInt16LE(offset + 8), crc = bytes.readUInt32LE(offset + 14);
    const compressed = bytes.readUInt32LE(offset + 18), uncompressed = bytes.readUInt32LE(offset + 22);
    const nameLength = bytes.readUInt16LE(offset + 26), extraLength = bytes.readUInt16LE(offset + 28);
    if (method !== 0 || compressed !== uncompressed) throw new Error("Unexpected ZIP compression.");
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + extraLength, data = bytes.subarray(start, start + compressed);
    if (data.length !== uncompressed || crc32(data) !== crc || contents.has(name)) throw new Error("ZIP entry integrity check failed.");
    names.push(name); contents.set(name, data); offset = start + compressed;
  }
  if (offset + 22 > bytes.length || bytes.readUInt32LE(offset) !== 0x02014b50 && bytes.readUInt32LE(offset) !== 0x06054b50) {
    // Central directory begins here; require an EOCD record at the end.
    const end = bytes.length - 22;
    if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50) throw new Error("ZIP central directory is missing.");
  }
  const end = bytes.length - 22;
  if (bytes.readUInt32LE(end) !== 0x06054b50 || bytes.readUInt16LE(end + 10) !== names.length) throw new Error("ZIP directory count mismatch.");
  return { names, contents };
}

export function createSvgPosterCollectionZip(input) {
  const spec = validateSpecification(input);
  const entries = spec.posters.map(poster => ({ name: "posters/" + poster.slug + ".svg", data: posterSvg(poster, spec.title) }));
  entries.push({ name: "collection-preview.svg", data: previewSvg(spec) });
  const readme = [
    spec.title, spec.subtitle, "",
    "ORIGINAL VECTOR POSTER COLLECTION",
    "Individual poster files: 18 x 24 inches (3:4), SVG vector format.",
    "Scale the SVG artwork to other print sizes without raster upscaling.",
    "The collection preview is a contact sheet and is not a substitute for the individual files.",
    "All characters and layouts in this package are generated from the supplied original design specification.",
    "",
    "FILES:",
    ...entries.map(entry => entry.name),
    "",
    "SHA-256:",
    ...entries.map(entry => createHash("sha256").update(entry.data).digest("hex") + "  " + entry.name),
  ].join("\n");
  entries.push({ name: "README.txt", data: readme });
  const bytes = zipStored(entries);
  if (!bytes.length || bytes.length > MAX_ZIP_BYTES) throw new RangeError("Poster ZIP exceeds the 8 MiB output limit.");
  const inspected = inspectZip(bytes);
  if (inspected.names.length !== spec.posters.length + 2 || !inspected.contents.has("collection-preview.svg") ||
      !inspected.contents.has("README.txt") || spec.posters.some(p => !inspected.contents.has("posters/" + p.slug + ".svg"))) {
    throw new Error("Poster ZIP contents do not match the specification.");
  }
  for (const [name, data] of inspected.contents) {
    if (name.endsWith(".svg")) {
      const svg = data.toString("utf8");
      if (!svg.startsWith("<?xml") || /<script\b|<foreignObject\b|\bon\w+\s*=|(?:href|src)\s*=|https?:\/\//i.test(svg)) {
        throw new Error("SVG safety verification failed.");
      }
    }
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    filename: FILENAME,
    media_type: MEDIA_TYPE,
    bytes,
    sha256,
    verification: {
      valid: true,
      archive_entries: inspected.names.length,
      poster_count: spec.posters.length,
      poster_dimensions: "18x24 inches (3:4), vector SVG",
      checks: ["ZIP local headers and central directory", "Entry CRC-32", "Exact expected entry set", "SVG script, event-handler, and external-reference rejection", "SHA-256 of exact ZIP bytes"],
    },
  };
}
