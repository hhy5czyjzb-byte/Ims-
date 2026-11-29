/** JSON voor momentopnames waarin datums datums blijven (`{"$date": "…"}`), bijv. een vastgesteld CO2-jaarverslag. */
export function toSnapshotJson(data: unknown): string {
  return JSON.stringify(data, function (this: Record<string, unknown>, key, value) {
    const raw = this[key];
    return raw instanceof Date ? { $date: raw.toISOString() } : value;
  });
}

export function fromSnapshotJson<T>(json: string): T {
  return JSON.parse(json, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 1 && typeof value.$date === "string"
      ? new Date(value.$date)
      : value,
  ) as T;
}
