// Un día cuenta como máximo una vez por categoría, aunque tenga dos turnos iguales.
export const workCategories = [
  { key: "work", label: "Trabajo", color: "#98613f" },
  { key: "free", label: "Libres", color: "#4b9468" },
  { key: "vacation", label: "Vacaciones", color: "#cd8525" },
  { key: "holiday", label: "Festivos", color: "#8054b8" },
  { key: "personal", label: "Asuntos propios", color: "#2878c7" },
  { key: "unemployed", label: "Paro", color: "#858b96" }
];

export function normalizeShiftName(name) {
  return String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/\s+/g, " ");
}

export function classifyShift(name) {
  const normalized = normalizeShiftName(name);
  if (!normalized) return null;
  if (["libre", "libres", "descanso", "descansos"].includes(normalized)) return "free";
  if (["vacacion", "vacaciones"].includes(normalized)) return "vacation";
  if (["festivo", "festivos"].includes(normalized)) return "holiday";
  if (["asunto propio", "asuntos propios"].includes(normalized)) return "personal";
  if (["paro", "desempleo"].includes(normalized)) return "unemployed";
  return "work"; // Los turnos personalizados de jornada también cuentan.
}

export function summarizeWorkDays(days, year, month = null) {
  const dates = Object.fromEntries(workCategories.map(({key}) => [key, []]));
  const prefix = month == null ? String(year) + "-" : `${year}-${String(month).padStart(2, "0")}-`;
  let registered = 0;
  Object.entries(days || {}).sort(([a],[b]) => a.localeCompare(b)).forEach(([date, data]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(prefix)) return;
    const categories = new Set((Array.isArray(data?.shifts) ? data.shifts : [])
      .map(shift => classifyShift(shift?.name)).filter(Boolean));
    if (categories.size) registered++;
    categories.forEach(key => dates[key].push(date));
  });
  return { dates, registered };
}

export function validQuota(value) {
  return Number.isInteger(value) && value >= 0 && value <= 366 ? value : null;
}

