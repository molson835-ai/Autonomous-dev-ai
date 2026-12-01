const HEADER_ALIASES = Object.freeze({
  sku: ["sku", "seller sku", "custom label", "custom label sku", "custom label (sku)"],
  itemNumber: ["item number", "ebay item number", "eBay item number", "item id", "listing id"],
  title: ["title", "item title", "product title", "listing title"],
  quantity: ["quantity", "qty", "available quantity", "quantity available", "available qty"],
  referenceQuantity: ["listed quantity reference only", "listed quantity (reference only)", "listed quantity reference", "listing quantity reference"],
  location: ["location", "storage location", "bin", "bin location"]
});

function normalizeHeader(value) {
  return String(value ?? "").replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function parseCsv(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("The CSV file is empty.");
  const rows = [];
  let row = [], cell = "", quoted = false, closedQuote = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') { quoted = false; closedQuote = true; }
      else cell += char;
      continue;
    }
    if (closedQuote && char !== "," && char !== "\n" && char !== "\r") {
      throw new Error("The CSV contains unexpected characters after a closing quote.");
    }
    if (char === '"' && cell.length === 0 && !closedQuote) quoted = true;
    else if (char === '"') throw new Error("The CSV contains a quote inside an unquoted field.");
    else if (char === ",") { row.push(cell); cell = ""; closedQuote = false; }
    else if (char === "\n" || char === "\r") {
      row.push(cell); cell = ""; closedQuote = false;
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
      if (char === "\r" && text[i + 1] === "\n") i += 1;
    } else cell += char;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  row.push(cell);
  if (row.some(value => value.trim() !== "")) rows.push(row);
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one data row.");
  if (rows.length > 100001) throw new Error("The CSV exceeds the 100,000 data-row limit. Split it into smaller files and try again.");

  const headers = rows[0].map(normalizeHeader);
  if (headers.some(header => !header)) throw new Error("Every CSV column needs a header.");
  if (new Set(headers).size !== headers.length) throw new Error("The CSV has duplicate column headers.");
  const inconsistentRow = rows.slice(1).findIndex(values => values.length !== headers.length);
  if (inconsistentRow !== -1) {
    const rowNumber = inconsistentRow + 2;
    throw new Error(`Row ${rowNumber} has ${rows[inconsistentRow + 1].length} columns; the header has ${headers.length}. Check for a missing or extra comma.`);
  }
  return rows.slice(1).map((values, index) => {
    const record = { _row: index + 2 };
    headers.forEach((header, column) => { record[header] = String(values[column] ?? ""); });
    return record;
  });
}

function findField(row, field) {
  for (const alias of HEADER_ALIASES[field]) {
    const key = normalizeHeader(alias);
    if (Object.hasOwn(row, key)) return row[key];
  }
  return "";
}

function dataset(csv, kind) {
  const parsed = parseCsv(csv);
  const hasField = field => parsed.some(row =>
    Object.keys(row).some(key => HEADER_ALIASES[field].some(alias => normalizeHeader(alias) === key))
  );
  if (!hasField("sku") && !hasField("itemNumber")) throw new Error("Missing SKU or Item number column. Use SKU, Custom label, or Item number.");
  if (!hasField("quantity")) throw new Error("Missing quantity column. Use Quantity or Available quantity.");
  return parsed.map(row => {
    const rawSku = findField(row, "sku");
    const rawQuantity = findField(row, "quantity");
    const trimmedQuantity = rawQuantity.trim();
    let quantity = null;
    let quantityState = "missing";
    if (trimmedQuantity !== "") {
      if (/^\d+$/.test(trimmedQuantity) && Number.isSafeInteger(Number(trimmedQuantity))) {
        quantity = Number(trimmedQuantity);
        quantityState = "valid";
      } else {
        quantity = NaN;
        quantityState = "invalid";
      }
    }
    return {
      row: row._row,
      sku: rawSku,
      itemNumber: findField(row, "itemNumber"),
      referenceQuantity: findField(row, "referenceQuantity").trim(),
      title: findField(row, "title"),
      quantity,
      quantityState,
      location: kind === "inventory" ? findField(row, "location") : ""
    };
  });
}

function cleanIdentifier(row, kind, issues) {
  if (row.sku.trim() === "" && row.itemNumber.trim() !== "") {
    if (row.itemNumber !== row.itemNumber.trim()) {
      issues.push({
        type: "identifier-whitespace", severity: "warning", sku: row.sku, title: row.title,
        activeQuantity: kind === "active" ? row.quantity ?? "" : "",
        stockQuantity: kind === "inventory" ? row.quantity ?? "" : "",
        location: row.location, rows: String(row.row),
        details: `Row ${row.row} has leading or trailing Item number whitespace. It was not matched.`
      });
      return false;
    }
    row.matchKey = `item:${row.itemNumber}`;
    row.matchIdentifier = row.itemNumber;
    row.identifierType = "Item number";
    return true;
  }
  if (row.sku.trim() === "") {
    issues.push({
      type: kind === "active" ? "listing-missing-sku" : "inventory-missing-sku",
      severity: "warning", sku: row.sku, title: row.title,
      activeQuantity: kind === "active" ? row.quantity ?? "" : "",
      stockQuantity: kind === "inventory" ? row.quantity ?? "" : "",
      location: row.location, rows: String(row.row),
      details: `Row ${row.row} has an empty or whitespace-only SKU and cannot be matched safely.`
    });
    return false;
  }
  if (row.sku !== row.sku.trim()) {
    issues.push({
      type: "identifier-whitespace", severity: "warning", sku: row.sku, title: row.title,
      activeQuantity: kind === "active" ? row.quantity ?? "" : "",
      stockQuantity: kind === "inventory" ? row.quantity ?? "" : "",
      location: row.location, rows: String(row.row),
      details: `Row ${row.row} has leading or trailing SKU whitespace. The raw identifier is preserved and was not matched.`
    });
    return false;
  }
  row.matchKey = `sku:${row.sku}`;
  row.matchIdentifier = row.sku;
  row.identifierType = "SKU";
  return true;
}

function rowMatchKey(row) {
  if (row.sku.trim() !== "" && row.sku === row.sku.trim()) return `sku:${row.sku}`;
  if (row.sku.trim() === "" && row.itemNumber.trim() !== "" && row.itemNumber === row.itemNumber.trim()) return `item:${row.itemNumber}`;
  return "";
}

function groupBySku(rows, kind, issues, counterpartRows) {
  const candidates = new Map();
  for (const row of rows) {
    if (!cleanIdentifier(row, kind, issues)) continue;
    const group = candidates.get(row.matchKey) ?? [];
    group.push(row);
    candidates.set(row.matchKey, group);
  }

  const groups = new Map();
  const quarantined = new Set();
  for (const [matchKey, members] of candidates) {
    if (members.length > 1) {
      quarantined.add(matchKey);
      const otherRows = counterpartRows.filter(row => rowMatchKey(row) === matchKey);
      const ownLabel = kind === "active" ? "active" : "inventory";
      const otherLabel = kind === "active" ? "inventory" : "active";
      const activeMembers = kind === "active" ? members : otherRows;
      const inventoryMembers = kind === "inventory" ? members : otherRows;
      issues.push({
        type: kind === "active" ? "duplicate-listing-sku" : "duplicate-inventory-sku",
        severity: "warning", sku: members[0].sku, matchIdentifier: members[0].matchIdentifier, identifierType: members[0].identifierType, title: members.find(row => row.title)?.title ?? "",
        activeQuantity: kind === "active" ? "" : "",
        stockQuantity: kind === "inventory" ? "" : "",
        location: members.map(row => row.location).filter(Boolean).join("; "),
        rows: `active:${activeMembers.map(row => row.row).join(";")}; inventory:${inventoryMembers.map(row => row.row).join(";")}`,
        details: `${members[0].identifierType} is duplicated in the ${ownLabel} file (${members.length} rows); ${otherLabel} file has ${otherRows.length} row(s). Every row for this identifier is quarantined; no quantities were summed or matched.`
      });
      continue;
    }
    const row = members[0];
    if (row.quantityState === "invalid") {
      quarantined.add(matchKey);
      issues.push({
        type: kind === "active" ? "invalid-listing-quantity" : "invalid-inventory-quantity",
        severity: "warning", sku: row.sku, matchIdentifier: row.matchIdentifier, identifierType: row.identifierType, title: row.title,
        activeQuantity: kind === "active" ? row.quantity : "",
        stockQuantity: kind === "inventory" ? row.quantity : "",
        location: row.location, rows: String(row.row),
        details: `Row ${row.row} has a malformed, negative, or unsafe quantity. It was not matched.`
      });
      continue;
    }
    groups.set(matchKey, {
      sku: row.sku, matchIdentifier: row.matchIdentifier, identifierType: row.identifierType, title: row.title, quantity: row.quantity,
      referenceQuantity: row.referenceQuantity,
      locations: new Set(row.location ? [row.location] : []),
      rowNumbers: [row.row]
    });
  }
  return { groups, quarantined };
}

export function reconcileCsv(activeCsv, inventoryCsv) {
  const activeRows = dataset(activeCsv, "active");
  const inventoryRows = dataset(inventoryCsv, "inventory");
  const issues = [];
  const activeResult = groupBySku(activeRows, "active", issues, inventoryRows);
  const inventoryResult = groupBySku(inventoryRows, "inventory", issues, activeRows);
  const quarantined = new Set([...activeResult.quarantined, ...inventoryResult.quarantined]);
  const active = activeResult.groups;
  const inventory = inventoryResult.groups;
  for (const sku of quarantined) {
    active.delete(sku);
    inventory.delete(sku);
  }

  for (const [sku, listing] of active) {
    const stock = inventory.get(sku);
    if (!stock) {
      issues.push({
        type: "active-listing-without-stock", severity: "error", sku: listing.sku, matchIdentifier: listing.matchIdentifier, identifierType: listing.identifierType, title: listing.title,
        activeQuantity: listing.quantity ?? "", stockQuantity: "", location: "",
        rows: `active:${listing.rowNumbers.join(";")}; inventory:`,
        details: `An active listing has no matching unique, clean ${listing.identifierType} in the inventory file.`
      });
    } else if (listing.quantity === null && stock.quantity === null) {
      issues.push({
        type: "missing-quantity-both-sides", severity: "warning", sku: listing.sku, matchIdentifier: listing.matchIdentifier, identifierType: listing.identifierType, title: listing.title || stock.title,
        activeQuantity: "", stockQuantity: "", referenceQuantity: stock.referenceQuantity, location: [...stock.locations].join("; "),
        rows: `active:${listing.rowNumbers.join(";")}; inventory:${stock.rowNumbers.join(";")}`,
        details: "Quantity is blank in both source files; blank is not treated as zero."
      });
    } else if (listing.quantity === null || stock.quantity === null) {
      issues.push({
        type: "missing-quantity-one-side", severity: "warning", sku: listing.sku, matchIdentifier: listing.matchIdentifier, identifierType: listing.identifierType, title: listing.title || stock.title,
        activeQuantity: listing.quantity ?? "", stockQuantity: stock.quantity ?? "", referenceQuantity: stock.referenceQuantity,
        location: [...stock.locations].join("; "),
        rows: `active:${listing.rowNumbers.join(";")}; inventory:${stock.rowNumbers.join(";")}`,
        details: `Quantity is missing from the ${listing.quantity === null ? "active listing" : "inventory"} source; blank is not treated as zero.`
      });
    } else if (listing.quantity !== stock.quantity) {
      issues.push({
        type: "quantity-mismatch", severity: "error", sku: listing.sku, matchIdentifier: listing.matchIdentifier, identifierType: listing.identifierType, title: listing.title || stock.title,
        activeQuantity: listing.quantity, stockQuantity: stock.quantity, referenceQuantity: stock.referenceQuantity,
        location: [...stock.locations].join("; "),
        rows: `active:${listing.rowNumbers.join(";")}; inventory:${stock.rowNumbers.join(";")}`,
        details: `The active listing quantity differs from the recorded physical stock. Matched by ${listing.identifierType}.`
      });
    }
  }
  for (const [sku, stock] of inventory) {
    if (!active.has(sku)) {
      issues.push({
        type: "stock-not-listed", severity: "warning", sku: stock.sku, matchIdentifier: stock.matchIdentifier, identifierType: stock.identifierType, title: stock.title,
        activeQuantity: "", stockQuantity: stock.quantity ?? "", referenceQuantity: stock.referenceQuantity,
        location: [...stock.locations].join("; "),
        rows: `active:; inventory:${stock.rowNumbers.join(";")}`,
        details: `Inventory exists but no matching unique, clean ${stock.identifierType} was found in the active listings file.`
      });
    }
  }

  const errors = issues.filter(issue => issue.severity === "error").length;
  const warnings = issues.filter(issue => issue.severity === "warning").length;
  return {
    summary: {
      activeRows: activeRows.length,
      inventoryRows: inventoryRows.length,
      inventoryRowsWithReferenceQuantity: inventoryRows.filter(row => row.referenceQuantity !== "").length,
      activeSkus: active.size,
      inventorySkus: inventory.size,
      errors, warnings,
      matchedSkus: [...active.keys()].filter(key => inventory.has(key)).length,
      matchedByItemNumber: [...active.entries()].filter(([key, listing]) => key.startsWith("item:") && inventory.has(key)).length,
      quarantinedSkus: quarantined.size
    },
    issues: issues.sort((a, b) => a.severity.localeCompare(b.severity) || a.sku.localeCompare(b.sku) || a.type.localeCompare(b.type))
  };
}

export function issuesToCsv(issues) {
  const headers = ["severity", "issue", "sku", "match_identifier", "identifier_type", "title", "active_quantity", "stock_quantity", "listed_quantity_reference_only", "location", "source_rows", "details"];
  const quote = value => {
    const raw = String(value ?? "");
    // Prevent spreadsheet formula execution when users open exported issue reports.
    const text = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers, ...issues.map(issue => [
    issue.severity, issue.type, issue.sku, issue.matchIdentifier, issue.identifierType, issue.title,
    issue.activeQuantity, issue.stockQuantity, issue.referenceQuantity, issue.location, issue.rows, issue.details
  ])].map(row => row.map(quote).join(",")).join("\r\n");
}
