export function sanitizeMongoValue(value) {
  if (typeof value === "string") return value.replace(/\u0000/g, "");
  if (Array.isArray(value)) return value.map(sanitizeMongoValue);
  if (!value || typeof value !== "object" || value instanceof Date) return value;

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key.replace(/\u0000/g, ""),
    sanitizeMongoValue(item)
  ]));
}
