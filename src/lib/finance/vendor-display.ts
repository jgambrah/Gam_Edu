/**
 * Supplier display helpers for accounts-payable bills (audit CP3, D-054).
 *
 * Bills store `vendorId`; the supplier name used to be resolved ONLY by looking the vendor up. Deleting a supplier then
 * turned every historical bill into "Unknown Vendor". New bills now carry a `vendorName` snapshot (as purchase orders
 * already do) and displays fall back to it, so a historical record never loses who was owed.
 */
export interface VendorLike {
  id: string;
  name?: string;
}

export const UNKNOWN_VENDOR = 'Unknown Vendor';

export function resolveVendorName(
  vendors: ReadonlyArray<VendorLike> | null | undefined,
  vendorId: string | undefined,
  snapshotName?: string | null,
): string {
  const live = vendorId ? vendors?.find((v) => v.id === vendorId)?.name : undefined;
  if (live && live.trim()) return live;
  if (snapshotName && snapshotName.trim()) return snapshotName.trim();
  return UNKNOWN_VENDOR;
}

/** The immutable name snapshot to store on a new bill/PO (empty string when the vendor cannot be found). */
export function vendorNameSnapshot(vendors: ReadonlyArray<VendorLike> | null | undefined, vendorId: string): string {
  return vendors?.find((v) => v.id === vendorId)?.name?.trim() ?? '';
}
