/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

export const PAYMENT_SOURCE_KINDS = [
  'credit_card',
  'debit_card',
  'bank_account',
  'upi',
  'wallet',
  'unknown',
] as const;

export type PaymentSourceKind = typeof PAYMENT_SOURCE_KINDS[number];

export type PaymentSource = {
  kind: PaymentSourceKind;
  last4?: string;
  network?: string;
};

export type PaymentSourceCatalogEntry = {
  id: string;
  kind: PaymentSourceKind;
  last4: string;
  nickname?: string;
  hidden?: boolean;
};

const KIND_SET = new Set<string>(PAYMENT_SOURCE_KINDS);

export function extractLast4(raw: unknown): string | undefined {
  if (raw == null) {
    return undefined;
  }
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length !== 4) {
    return undefined;
  }
  return digits;
}

export function paymentSourceKey(source: {
  kind?: string;
  last4?: string;
}): string | null {
  const last4 = extractLast4(source.last4);
  if (!last4) {
    return null;
  }
  const kind = KIND_SET.has(String(source.kind || '')) ? String(source.kind) : 'unknown';
  return `${kind}|${last4}`;
}

export function remapPaymentSourceKey(key: unknown): string | null {
  if (typeof key !== 'string' || !key.trim()) {
    return null;
  }
  const trimmed = key.trim();
  if (trimmed === 'unknown') {
    return 'unknown';
  }
  const parts = trimmed.split('|').filter(Boolean);
  if (parts.length === 3) {
    return paymentSourceKey({kind: parts[1], last4: parts[2]});
  }
  if (parts.length === 2) {
    return paymentSourceKey({kind: parts[0], last4: parts[1]});
  }
  return paymentSourceKey({kind: 'unknown', last4: trimmed});
}

function optionalString(value: unknown, max = 40): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, max);
}

export function normalizePaymentSource(raw: unknown): PaymentSource | undefined {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const rec = raw as Record<string, unknown>;
  const kindRaw = String(rec.kind || 'unknown').toLowerCase().trim();
  const kind: PaymentSourceKind = KIND_SET.has(kindRaw) ? kindRaw as PaymentSourceKind : 'unknown';
  const last4 = extractLast4(rec.last4);
  const network = optionalString(rec.network, 20);
  const source: PaymentSource = {kind};
  if (last4) {
    source.last4 = last4;
  }
  if (network) {
    source.network = network;
  }
  if (kind === 'unknown' && !last4 && !network) {
    return {kind: 'unknown'};
  }
  return source;
}

export function hasIdentifiedPaymentSource(source: PaymentSource | undefined): boolean {
  return Boolean(source && source.kind !== 'unknown' && source.last4);
}

export function matchesPaymentSourceFilter(
  source: PaymentSource | undefined,
  selectedKeys: string[],
): boolean {
  if (selectedKeys.length === 0) {
    return true;
  }
  const key = source ? paymentSourceKey(source) : null;
  const isUnknown = !key;
  if (selectedKeys.includes('unknown') && isUnknown) {
    return true;
  }
  return Boolean(key && selectedKeys.includes(key));
}

const KIND_LABEL: Record<PaymentSourceKind, string> = {
  credit_card: 'Credit card',
  debit_card: 'Debit card',
  bank_account: 'A/c',
  upi: 'UPI',
  wallet: 'Wallet',
  unknown: 'Unknown',
};

export function formatPaidFrom(
  source: PaymentSource | null | undefined,
  catalog: PaymentSourceCatalogEntry[] = [],
): string | null {
  if (!source || (source.kind === 'unknown' && !source.last4)) {
    return null;
  }
  const key = paymentSourceKey(source);
  const nick = key
    ? catalog.find((item) => paymentSourceKey(item) === key)?.nickname
    : undefined;
  const parts = [
    KIND_LABEL[source.kind],
    source.last4 ? `••${source.last4}` : '',
  ].filter(Boolean);
  if (parts.length === 0) {
    return null;
  }
  const label = parts.join(' ');
  const trimmedNick = nick && nick.trim();
  return trimmedNick ? `${label} (${trimmedNick})` : label;
}

export function migratePaymentSourceCatalog(
  sources: PaymentSourceCatalogEntry[] | null | undefined,
): PaymentSourceCatalogEntry[] {
  const list = Array.isArray(sources) ? sources : [];
  const seen = new Map<string, PaymentSourceCatalogEntry>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const rec = raw as PaymentSourceCatalogEntry & {bank?: string};
    const kindRaw = String(rec.kind || 'unknown').toLowerCase().trim();
    const kind: PaymentSourceKind = KIND_SET.has(kindRaw) ? kindRaw as PaymentSourceKind : 'unknown';
    const last4 = extractLast4(rec.last4);
    if (!last4) {
      continue;
    }
    const key = `${kind}|${last4}`;
    const existing = seen.get(key);
    const nick = optionalString(rec.nickname, 40);
    if (!existing) {
      const entry: PaymentSourceCatalogEntry = {
        id: key.replace(/\|/g, '-'),
        kind,
        last4,
      };
      if (nick) {
        entry.nickname = nick;
      }
      if (rec.hidden) {
        entry.hidden = true;
      }
      seen.set(key, entry);
      continue;
    }
    if (!existing.nickname && nick) {
      existing.nickname = nick;
    }
  }
  return Array.from(seen.values());
}

export function upsertPaymentSourceCatalog(
  sources: PaymentSourceCatalogEntry[] | null | undefined,
  seen: PaymentSource,
): PaymentSourceCatalogEntry[] {
  const list = migratePaymentSourceCatalog(sources);
  const key = paymentSourceKey(seen);
  if (!key) {
    return list;
  }
  const existing = list.find((item) => paymentSourceKey(item) === key);
  if (existing) {
    return list;
  }
  list.push({
    id: key.replace(/\|/g, '-'),
    kind: seen.kind,
    last4: seen.last4 as string,
  });
  return list;
}

export function visiblePaymentSources(
  catalog: PaymentSourceCatalogEntry[],
): PaymentSourceCatalogEntry[] {
  return catalog.filter((item) => !item.hidden);
}
