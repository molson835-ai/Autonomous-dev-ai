export type InventoryComparisonKind = "quantity" | "cost";
export interface InventoryComparison {
  name: string;
  expectedField: string;
  countedField: string;
  kind: InventoryComparisonKind;
}
export interface InventoryReconciliationInput {
  expectedRecords: Array<Record<string, string | number | boolean | null>>;
  countedRecords: Array<Record<string, string | number | boolean | null>>;
  expectedIdentifierField: string;
  countedIdentifierField: string;
  comparisons: InventoryComparison[];
}
export function reconcileInventory(input: InventoryReconciliationInput): Record<string, unknown>;
