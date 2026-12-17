// OUI-001: manter vazio até aprovação da fonte (handoff/codex/OUI-001.md).
const assignments = [];

export function normalizeMac(mac) {
  if (typeof mac !== "string") return "";
  const value = mac.trim().toUpperCase();
  if (!/^(?:[0-9A-F]{12}|[0-9A-F]{2}([:-])[0-9A-F]{2}(?:\1[0-9A-F]{2}){4}|[0-9A-F]{4}(?:\.[0-9A-F]{4}){2})$/.test(value)) return "";
  return value.replace(/[:.-]/g, "");
}

export function createVendorLookup(entries) {
  const index = new Map();
  for (const [prefix, name] of entries) {
    if (typeof prefix !== "string" || !/^[0-9A-F]{6}(?:[0-9A-F]|[0-9A-F]{3})?$/.test(prefix)) throw new Error("Prefixo OUI inválido");
    if (typeof name !== "string" || !name.trim()) throw new Error("Organização ausente");
    const vendor = name.trim();
    if (index.has(prefix) && index.get(prefix) !== vendor) throw new Error("Prefixo OUI conflitante");
    index.set(prefix, vendor);
  }
  return (mac) => {
    const unknown = "Desconhecido";
    const hex = normalizeMac(mac);
    if (!hex) return unknown;
    const first = parseInt(hex.slice(0, 2), 16);
    if (hex === "000000000000" || (first & 1)) return unknown;
    if (first & 2) return "MAC local/privado";
    return index.get(hex.slice(0, 9)) || index.get(hex.slice(0, 7)) || index.get(hex.slice(0, 6)) || unknown;
  };
}

export const lookupVendor = createVendorLookup(assignments);
