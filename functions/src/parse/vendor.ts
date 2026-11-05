/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {normalizeVendor, resolveVendorTagTiered} from './vendorKey';

export function isOutsideExpenseWindow(istHour: number): boolean {
  return istHour < 9 || istHour > 22;
}

export function canonicalizeVendor(vendor: string): string {
  return normalizeVendor(vendor);
}

export function resolveVendorTag(
  canonicalVendor: string,
  vendorTagList: Array<{vendor?: string; tag?: string}> | null | undefined,
): string | undefined {
  const match = resolveVendorTagTiered(canonicalVendor, vendorTagList);
  return match && match.tag ? match.tag : undefined;
}
