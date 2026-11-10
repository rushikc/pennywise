/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

export type VendorParts = {
  name: string;
  upiId: string | null;
  maskedLast4: string | null;
  handle: string | null;
};

export type VendorTagTier = 'exact' | 'upi' | 'name' | 'masked';

export type VendorTagMatch = {
  tag: string | null;
  tier: VendorTagTier;
  ambiguous?: true;
};

export type VendorHint = {
  vendor: string;
  tag: string;
};

export const VENDOR_HINT_LIMIT = 40;

type VendorTagEntry = {
  canonical: string;
  parts: VendorParts;
  tag: string;
};

const ID_TOKEN = /[^\s@]+@[^\s@]+/;
const MASKED_LAST4 = /\*+\D*(\d{4})$/;

function collapseWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeVendor(raw: unknown): string {
  let value = collapseWhitespace(String(raw ?? ''));
  value = value.replace(/upi:\s*/gi, '');
  value = value.replace(/[()]/g, ' ');
  value = collapseWhitespace(value);
  const tokens = value.length === 0 ? [] : value.split(' ');
  const idIndex = tokens.findIndex((token) => token.includes('@'));
  if (idIndex >= 0) {
    const id = tokens[idIndex];
    const nameTokens = tokens.filter((_, index) => index !== idIndex);
    value = nameTokens.length > 0 ? `${nameTokens.join(' ')} ${id}` : id;
  }
  return value.toUpperCase().substring(0, 100);
}

export function vendorParts(raw: unknown): VendorParts {
  const canonical = normalizeVendor(raw);
  const tokens = canonical.length === 0 ? [] : canonical.split(' ');
  const idToken = tokens.find((token) => token.includes('@')) || null;
  const name = tokens.filter((token) => token !== idToken).join(' ');
  if (!idToken) {
    return {name, upiId: null, maskedLast4: null, handle: null};
  }
  const at = idToken.indexOf('@');
  const local = idToken.slice(0, at);
  const handle = idToken.slice(at + 1) || null;
  if (local.includes('*')) {
    const last4 = local.match(MASKED_LAST4);
    return {name, upiId: null, maskedLast4: last4 ? last4[1] : null, handle};
  }
  if (!ID_TOKEN.test(idToken)) {
    return {name, upiId: null, maskedLast4: null, handle};
  }
  return {name, upiId: idToken, maskedLast4: null, handle};
}

function uniqueTag(entries: VendorTagEntry[]): {tag: string} | {ambiguous: true} | null {
  const tags = new Set(entries.map((entry) => entry.tag));
  if (tags.size === 0) {
    return null;
  }
  if (tags.size > 1) {
    return {ambiguous: true};
  }
  return {tag: entries[0].tag};
}

function catalog(
  vendorTagList: Array<{vendor?: string; tag?: string}> | null | undefined,
): VendorTagEntry[] {
  const list = Array.isArray(vendorTagList) ? vendorTagList : [];
  const entries: VendorTagEntry[] = [];
  for (const entry of list) {
    if (!entry || entry.vendor == null || entry.tag == null) {
      continue;
    }
    const tag = String(entry.tag);
    if (!tag.trim()) {
      continue;
    }
    entries.push({
      canonical: normalizeVendor(entry.vendor),
      parts: vendorParts(entry.vendor),
      tag,
    });
  }
  return entries;
}

function finish(
  picked: {tag: string} | {ambiguous: true} | null,
  tier: VendorTagTier,
): VendorTagMatch | null {
  if (!picked) {
    return null;
  }
  if ('ambiguous' in picked) {
    return {tag: null, tier, ambiguous: true};
  }
  return {tag: picked.tag, tier};
}

export function resolveVendorTagTiered(
  vendor: string,
  vendorTagList: Array<{vendor?: string; tag?: string}> | null | undefined,
): VendorTagMatch | null {
  const entries = catalog(vendorTagList);
  const canonical = normalizeVendor(vendor);
  const parts = vendorParts(vendor);

  const exact = finish(uniqueTag(entries.filter((entry) => entry.canonical === canonical)), 'exact');
  if (exact) {
    return exact;
  }

  if (parts.upiId) {
    const upiHits = entries.filter((entry) => entry.parts.upiId && entry.parts.upiId === parts.upiId);
    const upi = finish(uniqueTag(upiHits), 'upi');
    if (upi) {
      return upi;
    }
  }

  if (parts.name) {
    const nameHits = entries.filter((entry) => {
      if (entry.parts.name === parts.name) {
        return true;
      }
      return entry.canonical === parts.name;
    });
    const name = finish(uniqueTag(nameHits), 'name');
    if (name) {
      return name;
    }
  }

  if (parts.maskedLast4 && parts.handle) {
    const maskedHits = entries.filter((entry) => {
      if (!entry.parts.upiId || entry.parts.handle !== parts.handle) {
        return false;
      }
      const local = entry.parts.upiId.slice(0, entry.parts.upiId.indexOf('@'));
      return local.endsWith(parts.maskedLast4 as string);
    });
    const masked = finish(uniqueTag(maskedHits), 'masked');
    if (masked) {
      return masked;
    }
  }

  return null;
}

function haystackMatchesParts(haystack: string, parts: VendorParts): boolean {
  if (parts.upiId && haystack.includes(parts.upiId)) {
    return true;
  }
  if (parts.maskedLast4 && parts.handle) {
    const handle = parts.handle.toUpperCase();
    if (haystack.includes(parts.maskedLast4) && haystack.includes(handle)) {
      return true;
    }
  }
  const tokens = parts.name.split(' ').filter((token) => token.length >= 2);
  return tokens.some((token) => haystack.includes(token));
}

export function selectVendorHints(
  emailText: string,
  vendorTagList: Array<{vendor?: string; tag?: string}> | null | undefined,
  limit = VENDOR_HINT_LIMIT,
): VendorHint[] {
  const haystack = String(emailText || '').toUpperCase();
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : VENDOR_HINT_LIMIT;
  const hints: VendorHint[] = [];
  for (const entry of catalog(vendorTagList)) {
    if (hints.length >= cap) {
      break;
    }
    if (!haystackMatchesParts(haystack, entry.parts)) {
      continue;
    }
    hints.push({vendor: entry.canonical, tag: entry.tag});
  }
  return hints;
}
