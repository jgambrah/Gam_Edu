import { describe, expect, it } from 'vitest';
import { resolveVendorName, UNKNOWN_VENDOR, vendorNameSnapshot } from './vendor-display';

const vendors = [{ id: 'v1', name: 'Kofi Stationery' }, { id: 'v2', name: '  ' }];

describe('supplier display on historical bills (D-054)', () => {
  it('uses the live supplier name when the supplier still exists', () => {
    expect(resolveVendorName(vendors, 'v1', 'Old Snapshot')).toBe('Kofi Stationery');
  });
  it('keeps the recorded name after the supplier document is deleted (synthetic deletion)', () => {
    const afterDelete = vendors.filter((v) => v.id !== 'v1');
    expect(resolveVendorName(afterDelete, 'v1', 'Kofi Stationery')).toBe('Kofi Stationery');
  });
  it('old bills without a snapshot still degrade to Unknown Vendor rather than throwing', () => {
    expect(resolveVendorName([], 'v1', undefined)).toBe(UNKNOWN_VENDOR);
    expect(resolveVendorName(undefined, undefined, null)).toBe(UNKNOWN_VENDOR);
    expect(resolveVendorName(vendors, 'v2', '')).toBe(UNKNOWN_VENDOR);
  });
  it('snapshot is the trimmed live name, or empty when the vendor is unknown', () => {
    expect(vendorNameSnapshot(vendors, 'v1')).toBe('Kofi Stationery');
    expect(vendorNameSnapshot(vendors, 'zzz')).toBe('');
    expect(vendorNameSnapshot(undefined, 'v1')).toBe('');
  });
});
