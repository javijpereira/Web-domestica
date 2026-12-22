// Configuración local de FullCalendar: sin añadir una dependencia externa.
export const spanishCalendar = {
  code: "es",
  week: { dow: 1, doy: 4 },
  buttonText: { today: "Hoy", month: "Mes", week: "Semana", day: "Día", list: "Lista" },
  weekText: "Sem",
  allDayText: "Todo el día",
  moreLinkText: "más",
  noEventsText: "No hay eventos este mes"
};

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
