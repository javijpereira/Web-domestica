console.log("Calendario laboral iniciado");

import { db } from "../firebase.js";
import { doc, setDoc, getDoc, getDocs, deleteDoc, collection, writeBatch } 
from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

import { spanishCalendar, localDateKey } from "./calendar-ui.js";
import { workCategories, summarizeWorkDays, validQuota } from "./work-summary.js";

// El calendario usa la instancia importada directamente; no depende del orden
// de inicialización de window.db en otros módulos.
window.db = db;

// ======================================================
// VARIABLES GLOBALES
// ======================================================

window.workCalendar = null;
window.selectedWorkMember = null;
window.selectedRange = [];
window.workDaysCache = {};
window.workTemplates = [];
window.selectedTemplateShifts = [];
window.currentEditingTemplate = null;

// ======================================================
// UTILIDADES

// ======================================================

// ======================================================
// PINTAR DÍA (SEGURO)
// ======================================================

function paintWorkCell(cell, date) {
  cell.querySelectorAll(".work-bg,.work-text,.work-note-indicator,.work-cell-content").forEach(el => el.remove());
  const data = window.workDaysCache[date];
  if (!data || cell.classList.contains("fc-day-other")) return;
  const frame = cell.querySelector(".fc-daygrid-day-frame");
  if (!frame) return;
  const content = document.createElement("div");
  content.className = "work-cell-content";
  const shifts = Array.from(new Map((data.shifts || []).map(shift => [
    `${String(shift.name || "").trim().toLocaleLowerCase("es")}|${String(shift.color || "").toLowerCase()}`, shift
  ])).values()).filter(shift => shift.name);
  shifts.forEach(shift => {
    const chip = document.createElement("span");
    chip.className = "work-day-chip";
    chip.style.setProperty("--shift-color", /^#[0-9a-f]{6}$/i.test(shift.color) ? shift.color : "#858b96");
    const name = document.createElement("span");
    name.className = "work-day-chip-name";
    const fullName = String(shift.name).toLocaleLowerCase("es");
    name.textContent = fullName;
    chip.append(name);
    if (fullName === "vacaciones") {
      name.classList.add("work-chip-full");
      const short = document.createElement("span");
      short.className = "work-chip-short";
      short.textContent = "vacac.";
      short.setAttribute("aria-hidden", "true");
      chip.append(short);
    }
    if (shift.start && shift.end) {
      const hours = document.createElement("small");
      hours.textContent = `${shift.start}–${shift.end}`;
      chip.append(hours);
    }
    chip.title = fullName + (shift.start && shift.end ? ` · ${shift.start}–${shift.end}` : "");
    chip.setAttribute("aria-label",chip.title);
    content.append(chip);
  });
  if (data.note) {
    const badge = document.createElement("span");
    badge.className = "work-cell-note";
    badge.textContent = "●";
    badge.title = data.note;
    badge.setAttribute("aria-label", "Nota: " + data.note);
    content.append(badge);
  }
  frame.append(content);
}

function repaintDay(date) {
  document.querySelectorAll("#workCalendar .fc-daygrid-day[data-date]").forEach(cell => {
    if (cell.dataset.date === date) paintWorkCell(cell, date);
  });
}

function repaintVisibleWorkDays() {
  document.querySelectorAll("#workCalendar .fc-daygrid-day[data-date]").forEach(cell => paintWorkCell(cell, cell.dataset.date));
}

// ======================================================
// INICIAR CALENDARIO
// ======================================================

function initWorkCalendar(){
  const calendarEl = document.getElementById("workCalendar");
  if(!calendarEl || window.workCalendar || !window.FullCalendar) return;

  window.workCalendar = new FullCalendar.Calendar(calendarEl, {
    initialView: "dayGridMonth",
    locale: spanishCalendar,
    firstDay: 1,
    height: "auto",
    fixedWeekCount: false,
    showNonCurrentDates: false,
    headerToolbar: { left: "title", center: "", right: "prev,next today" },
    titleFormat: { month: "long", year: "numeric" },
    dayHeaderFormat: { weekday: "short" },
    selectable: true,
    selectMirror: true,
    selectAllow(info) {
      const view=window.workCalendar?.view;
      return !!view && info.start >= view.currentStart && info.end <= view.currentEnd;
    },
    editable: false,
    select(info) {
      if (!window.selectedWorkMember || daysState !== "ready") return;
      const start = new Date(info.startStr.slice(0,10) + "T00:00:00");
      const end = new Date(info.endStr.slice(0,10) + "T00:00:00");
      const days = [];
      while (start < end) {
        if (start >= info.view.currentStart && start < info.view.currentEnd) days.push(localDateKey(start));
        start.setDate(start.getDate() + 1);
      }
      if (!days.length) return;
      window.selectedRange = days;
      openDayModal(days[0]).catch(reportDayError);
    },
    dayCellDidMount(info) {
      if (!info.isOther) paintWorkCell(info.el, localDateKey(info.date));
    },
    datesSet(info) {
      repaintVisibleWorkDays();
      if (workView === "calendar") {
        summaryDate = new Date(info.view.currentStart.getFullYear(), info.view.currentStart.getMonth(), 1);
      }
      renderWorkSummary();
    }
  });

  // También funciona con toque en pantalla y sin arrastrar.
  if (!calendarEl.dataset.workClickBound) {
    calendarEl.dataset.workClickBound = "true";
    calendarEl.addEventListener("click", event => {
      const cell = event.target.closest(".fc-daygrid-day[data-date]:not(.fc-day-other)");
      if (!cell || !window.selectedWorkMember || daysState !== "ready") return;
      if (!document.getElementById("workDayModal").classList.contains("hidden")) return;
      window.selectedRange = [cell.dataset.date];
      openDayModal(cell.dataset.date).catch(reportDayError);
    });
  }

  window.workCalendar.render();

  // 🔥 FIX 1: evitar congelación al entrar
  if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
}

// ======================================================
// CARGAR TURNOS DE UN MIEMBRO
// ======================================================

let memberLoadVersion = 0;
let daysState = "loading";
let quotasState = "loading";
let annualQuotas = {};
let workView = "calendar";
let summaryMode = "month";
let summaryDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let loadedMember = null;
let loadedHousehold = null;
let quotaEditContext = null;
const el = id => document.getElementById(id);

function isActiveMember(household, member) {
  return household === window.currentHouseholdId && member === window.selectedWorkMember;
}

window.loadWorkDaysForMember = async function(memberId) {
  const household = window.currentHouseholdId;
  if (!household || !memberId) return;
  const token = ++memberLoadVersion;
  loadedMember = memberId;
  loadedHousehold = household;
  window.workDaysCache = {};
  annualQuotas = {};
  daysState = quotasState = "loading";
  repaintVisibleWorkDays();
  renderWorkSummary();
  const active = () => token === memberLoadVersion && isActiveMember(household, memberId);
  const daysLoad = getDocs(collection(db, "households", household, "workSchedules", memberId, "days"))
    .then(snap => {
      if (!active()) return;
      const days = {};
      snap.forEach(day => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day.id)) days[day.id] = day.data();
      });
      window.workDaysCache = days;
      daysState = "ready";
      repaintVisibleWorkDays();
    }).catch(error => {
      if (!active()) return;
      daysState = "error";
      console.warn("No se pudieron cargar las jornadas:", error);
    }).finally(() => { if (active()) renderWorkSummary(); });
  const quotaLoad = getDoc(doc(db, "households", household, "workSchedules", memberId))
    .then(snap => {
      if (!active()) return;
      annualQuotas = snap.exists() ? (snap.data().annualQuotas || {}) : {};
      quotasState = "ready";
    }).catch(error => {
      if (!active()) return;
      quotasState = "error";
      console.warn("No se pudieron cargar los cupos:", error);
    }).finally(() => { if (active()) renderWorkSummary(); });
  await Promise.all([daysLoad, quotaLoad]);
  if (active() && window.workCalendar && workView === "calendar") window.workCalendar.updateSize();
};

function setStatus(node, message) {
  node.textContent = message;
  node.classList.toggle("hidden", !message);
}

function createQuotaCard(label, color, usedDates, quota) {
  const card = document.createElement("article");
  card.className = "work-quota-card";
  card.style.setProperty("--quota-color", color);
  const head = document.createElement("div");
  head.className = "quota-card-head";
  const title = document.createElement("h4");
  title.textContent = label;
  const remaining = document.createElement("strong");
  remaining.className = "quota-remaining";
  if (quota === null) remaining.textContent = usedDates.length + (usedDates.length === 1 ? " anotado" : " anotados");
  else if (usedDates.length > quota) {
    remaining.textContent = (usedDates.length - quota) + " de exceso";
    remaining.classList.add("quota-over");
  } else remaining.textContent = (quota - usedDates.length) + (quota - usedDates.length === 1 ? " restante" : " restantes");
  head.append(title, remaining);
  card.append(head);
  const caption = document.createElement("p");
  caption.className = "quota-caption";
  caption.textContent = quota === null ? "Sin cupo configurado" : `${usedDates.length} de ${quota} días anotados`;
  card.append(caption);
  if (quota !== null && quota > 0) {
    const track = document.createElement("div");
    track.className = "quota-progress";
    const fill = document.createElement("span");
    fill.style.width = Math.min(100, usedDates.length / quota * 100) + "%";
    track.append(fill); card.append(track);
  }
  if (quota !== null || usedDates.length) {
    const checks = document.createElement("div");
    checks.className = "quota-checks";
    checks.setAttribute("aria-label", `${usedDates.length} anotados${quota === null ? "" : " de " + quota}`);
    const slots = Math.max(quota ?? 0, usedDates.length);
    // Para cupos grandes se evita llenar la pantalla: el detalle sigue mostrando las fechas.
    const visibleSlots = Math.min(slots, 28);
    for (let i=0; i<visibleSlots; i++) {
      const check = document.createElement("span");
      check.className = "quota-check" + (i < usedDates.length ? " used" : "") + (quota !== null && i >= quota ? " excess" : "");
      check.textContent = i < usedDates.length ? "✓" : "";
      check.title = i < usedDates.length ? usedDates[i] : "Disponible";
      check.setAttribute("aria-hidden", "true");
      checks.append(check);
    }
    if (slots > visibleSlots) {
      const more = document.createElement("span");
      more.className = "quota-more";
      more.textContent = "+" + (slots - visibleSlots);
      checks.append(more);
    }
    if (slots) card.append(checks);
  }
  if (usedDates.length) {
    const detail = document.createElement("details");
    detail.className = "quota-dates";
    const summary = document.createElement("summary");
    summary.textContent = "Ver fechas anotadas (" + usedDates.length + ")";
    detail.append(summary);
    const list = document.createElement("ul");
    usedDates.forEach(date => {
      const li = document.createElement("li");
      li.textContent = "✓ " + new Date(date + "T00:00:00").toLocaleDateString("es-ES", {day:"numeric",month:"short"});
      list.append(li);
    });
    detail.append(list); card.append(detail);
  }
  return card;
}

function renderWorkSummary() {
  const year = summaryDate.getFullYear(), month = summaryDate.getMonth() + 1;
  el("workSummaryPeriod").textContent = summaryMode === "year" ? String(year) :
    summaryDate.toLocaleDateString("es-ES", {month:"long",year:"numeric"});
  el("workQuotaYear").textContent = year;
  const ready = daysState === "ready" && isActiveMember(loadedHousehold, loadedMember);
  const daysMessage = daysState === "error" ? "No se han podido cargar los turnos. Vuelve a seleccionar el miembro para reintentar." : ready ? "" : "Cargando jornadas…";
  setStatus(el("workCalendarStatus"), daysMessage);
  setStatus(el("workSummaryStatus"), daysMessage);
  el("workSummaryContent").classList.toggle("hidden", !ready);
  if (!ready) return;
  const annual = summarizeWorkDays(window.workDaysCache, year);
  const period = summaryMode === "year" ? annual : summarizeWorkDays(window.workDaysCache, year, month);
  const metrics = workCategories.map(category => {
    const item = document.createElement("div");
    item.className = "work-summary-metric";
    item.style.setProperty("--metric-color",category.color);
    const value = document.createElement("strong");
    value.textContent = period.dates[category.key].length;
    const label = document.createElement("span");
    label.textContent = category.label;
    item.append(value,label);
    return item;
  });
  el("workSummaryCounts").replaceChildren(...metrics);
  const quotaReady = quotasState === "ready";
  el("editWorkQuotasBtn").disabled = !quotaReady;
  setStatus(el("workQuotaStatus"), quotaReady ? "" : quotasState === "error" ?
    "No se han podido consultar los cupos. Comprueba los permisos de Firestore o vuelve a seleccionar el miembro." : "Cargando cupos…");
  const config = annualQuotas[year] || {};
  el("workQuotaCards").replaceChildren(...(quotaReady ? [
    createQuotaCard("Festivos","#8054b8",annual.dates.holiday,validQuota(config.holiday)),
    createQuotaCard("Asuntos propios","#2878c7",annual.dates.personal,validQuota(config.personal))
  ] : []));
}

function setWorkView(view) {
  workView = view;
  mostrarPlaceholder();
  if (view === "summary") renderWorkSummary();
  else if (window.workCalendar) {
    window.workCalendar.gotoDate(summaryDate);
    requestAnimationFrame(() => { window.workCalendar.updateSize(); repaintVisibleWorkDays(); });
  }
}

el("workCalendarViewBtn").addEventListener("click", () => setWorkView("calendar"));
el("workSummaryViewBtn").addEventListener("click", () => setWorkView("summary"));
el("workMonthlyBtn").addEventListener("click", () => {
  summaryMode = "month"; el("workMonthlyBtn").setAttribute("aria-pressed","true"); el("workAnnualBtn").setAttribute("aria-pressed","false");
  renderWorkSummary();
});
el("workAnnualBtn").addEventListener("click", () => {
  summaryMode = "year"; el("workAnnualBtn").setAttribute("aria-pressed","true"); el("workMonthlyBtn").setAttribute("aria-pressed","false");
  renderWorkSummary();
});
function moveSummaryPeriod(delta) {
  summaryDate = new Date(summaryDate.getFullYear() + (summaryMode === "year" ? delta : 0), summaryDate.getMonth() + (summaryMode === "month" ? delta : 0), 1);
  renderWorkSummary();
}
el("workSummaryPrev").addEventListener("click", () => moveSummaryPeriod(-1));
el("workSummaryNext").addEventListener("click", () => moveSummaryPeriod(1));

el("editWorkQuotasBtn").addEventListener("click", () => {
  if (quotasState !== "ready" || !isActiveMember(loadedHousehold, loadedMember)) return;
  const year = summaryDate.getFullYear();
  quotaEditContext = { household: loadedHousehold, member: loadedMember, year };
  const existing = annualQuotas[year] || {};
  el("workHolidayQuota").value = validQuota(existing.holiday) ?? "";
  el("workPersonalQuota").value = validQuota(existing.personal) ?? "";
  el("workQuotaContext").textContent = `${el("activeWorkMemberName").textContent} · ${year}`;
  setStatus(el("workQuotaFormError"), "");
  el("workQuotaModal").classList.remove("hidden");
});
function closeQuotaEditor() {
  if (el("saveWorkQuotasBtn").disabled) return;
  quotaEditContext = null;
  el("workQuotaModal").classList.add("hidden");
}
el("closeWorkQuotasBtn").addEventListener("click", closeQuotaEditor);
el("workQuotaForm").addEventListener("submit", async event => {
  event.preventDefault();
  const context = quotaEditContext;
  if (!context || !isActiveMember(context.household,context.member)) return;
  const holidayInput = el("workHolidayQuota"), personalInput = el("workPersonalQuota");
  const readQuota = input => input.value === "" ? null : validQuota(input.valueAsNumber);
  const holiday = readQuota(holidayInput), personal = readQuota(personalInput);
  if ((holidayInput.value !== "" && holiday === null) || (personalInput.value !== "" && personal === null)) {
    setStatus(el("workQuotaFormError"), "Introduce números enteros entre 0 y 366."); return;
  }
  const button = el("saveWorkQuotasBtn");
  button.disabled = true;
  setStatus(el("workQuotaFormError"), "");
  try {
    await setDoc(doc(db,"households",context.household,"workSchedules",context.member),
      { annualQuotas: { [context.year]: { holiday, personal } } }, { merge:true });
    if (isActiveMember(context.household,context.member)) {
      annualQuotas[context.year] = { holiday, personal };
      renderWorkSummary();
    }
    el("workQuotaModal").classList.add("hidden");
    quotaEditContext = null;
  } catch (error) {
    console.error("Error guardando cupos:",error);
    setStatus(el("workQuotaFormError"), "No se han guardado los cupos. Comprueba la conexión y los permisos de Firestore.");
  } finally { button.disabled = false; }
});

// ======================================================
// MODAL
// ======================================================

let dayEditContext = null;

function reportDayError(error) {
  console.error("Error al abrir el editor laboral:", error);
  alert("No se ha podido abrir el editor. Comprueba la conexión e inténtalo de nuevo.");
}

async function openDayModal(dateStr) {
  if (daysState !== "ready" || !isActiveMember(loadedHousehold, loadedMember)) return;
  dayEditContext = { household: loadedHousehold, member: loadedMember, dates: [...window.selectedRange] };
  const data = window.workDaysCache[dateStr] || {};
  el("workSelectedDate").textContent = dayEditContext.dates.length > 1 ?
    dayEditContext.dates.length + " días seleccionados" : new Date(dateStr + "T00:00:00").toLocaleDateString("es-ES", {weekday:"long",day:"numeric",month:"long",year:"numeric"});
  for (let i=1;i<=2;i++) {
    const shift = data.shifts?.[i-1];
    el("workShiftName"+i).value = shift?.name || "";
    el("workShiftColor"+i).value = /^#[0-9a-f]{6}$/i.test(shift?.color) ? shift.color : i===1 ? "#4CAF50" : "#2196F3";
  }
  el("workDayNote").value = data.note || "";
  window.selectedTemplateShifts = [];
  el("workDayModal").querySelector("details").open = false;
  el("workDayModal").classList.remove("hidden");
  el("workDayModal").querySelector(".modal-card").scrollTop = 0;
  try { await loadWorkTemplates(); }
  catch (error) { console.warn("No se pudieron cargar los turnos personalizados:", error); }
}

// ======================================================
// GUARDAR
// ======================================================

async function commitWorkDays(remove = false) {
  const context = dayEditContext;
  if (!context?.dates.length || !isActiveMember(context.household,context.member)) return;
  const shifts = [];
  for (let i=1;i<=2;i++) {
    const name = el("workShiftName"+i).value.trim().toLocaleLowerCase("es");
    const color = el("workShiftColor"+i).value;
    if (name && !shifts.some(shift => shift.name === name && shift.color === color)) shifts.push({name,color});
  }
  const note = el("workDayNote").value.trim();
  if (!remove && !shifts.length && !note) return alert("Selecciona al menos un turno o escribe una nota.");
  if (remove && !confirm(context.dates.length > 1 ? "¿Eliminar los días seleccionados?" : "¿Eliminar los turnos y la nota de este día?")) return;
  const buttons = ["saveWorkDayBtn","deleteWorkShiftBtn","cancelWorkDayBtn"].map(el);
  buttons.forEach(button => button.disabled = true);
  try {
    const batch = writeBatch(db);
    const savedByDate = {};
    for (const date of context.dates) {
      const ref = doc(db,"households",context.household,"workSchedules",context.member,"days",date);
      if (remove) batch.delete(ref);
      else {
        const oldShifts = window.workDaysCache[date]?.shifts || [];
        // Conservar horas históricas cuando no se ha cambiado el turno.
        const mergedShifts = shifts.map(shift => {
          const old = oldShifts.find(item => String(item.name || "").toLocaleLowerCase("es") === shift.name && item.color === shift.color);
          return old ? {...old,...shift} : shift;
        });
        const data = { shifts: mergedShifts, note, updatedAt: new Date().toISOString() };
        savedByDate[date] = data;
        batch.set(ref,data);
      }
    }
    await batch.commit();
    if (isActiveMember(context.household,context.member)) {
      for (const date of context.dates) {
        if (remove) delete window.workDaysCache[date];
        else window.workDaysCache[date] = savedByDate[date];
      }
      repaintVisibleWorkDays();
      renderWorkSummary();
    }
    el("workDayModal").classList.add("hidden");
    dayEditContext = null;
    window.selectedRange = [];
    window.workCalendar?.unselect();
    window.dispatchEvent(new CustomEvent("micasa:work-updated"));
  } catch (error) {
    console.error("Error guardando jornada:",error);
    alert("No se han podido guardar los cambios. Comprueba la conexión y vuelve a intentarlo.");
  } finally { buttons.forEach(button => button.disabled = false); }
}
el("saveWorkDayBtn").addEventListener("click", () => commitWorkDays());
el("deleteWorkShiftBtn").addEventListener("click", () => commitWorkDays(true));
el("cancelWorkDayBtn").addEventListener("click", () => {
  dayEditContext = null;
  window.selectedRange = [];
  el("workDayModal").classList.add("hidden");
  window.workCalendar?.unselect();
});

// ======================================================
// BORRAR TURNOS INDIVIDUALES
// ======================================================

document.getElementById("deleteShift1Btn")?.addEventListener("click", ()=>{
  document.getElementById("workShiftName1").value="";
});

document.getElementById("deleteShift2Btn")?.addEventListener("click", ()=>{
  document.getElementById("workShiftName2").value="";
});

// ======================================================


// ======================================================




const memberPicker = document.getElementById("workMemberPicker");
const calendarToolbar = document.getElementById("workCalendarToolbar");
const activeMemberName = document.getElementById("activeWorkMemberName");

function mostrarPlaceholder() {
  const hasMember = !!window.selectedWorkMember;
  memberPicker?.classList.toggle("hidden", hasMember);
  calendarToolbar?.classList.toggle("hidden", !hasMember);
  el("workMemberViews").classList.toggle("hidden", !hasMember);
  el("workCalendarPanel").classList.toggle("hidden", !hasMember || workView !== "calendar");
  el("workCalendar").classList.toggle("hidden", !hasMember || workView !== "calendar");
  el("workSummaryPanel").classList.toggle("hidden", !hasMember || workView !== "summary");
  el("workCalendarViewBtn").setAttribute("aria-pressed", String(workView === "calendar"));
  el("workSummaryViewBtn").setAttribute("aria-pressed", String(workView === "summary"));
}

function resetWorkSelection() {
  ++memberLoadVersion;
  window.selectedWorkMember = null;
  window.selectedRange = [];
  window.workDaysCache = {};
  annualQuotas = {};
  loadedMember = loadedHousehold = null;
  daysState = quotasState = "loading";
  dayEditContext = quotaEditContext = null;
  el("workDayModal").classList.add("hidden");
  el("workQuotaModal").classList.add("hidden");
  el("workMemberSelect").value = "";
  repaintVisibleWorkDays();
  mostrarPlaceholder();
}

el("workMemberSelect").addEventListener("change", async event => {
  const member = event.target.value;
  if (!member) return resetWorkSelection();
  window.selectedWorkMember = member;
  window.selectedRange = [];
  window.workDaysCache = {};
  daysState = quotasState = "loading";
  if (activeMemberName) activeMemberName.textContent = event.target.selectedOptions[0]?.textContent || "";
  workView = "calendar";
  mostrarPlaceholder();
  initWorkCalendar();
  if (window.workCalendar) {
    window.workCalendar.gotoDate(summaryDate);
    window.workCalendar.updateSize();
  }
  await window.loadWorkDaysForMember(member);
});
el("backToWorkMembers").addEventListener("click", resetWorkSelection);
window.addEventListener("micasa:household-cleared",resetWorkSelection);
window.addEventListener("micasa:household-ready", event => {
  if (loadedHousehold && loadedHousehold !== event.detail?.householdId) resetWorkSelection();
});
document.addEventListener("DOMContentLoaded", mostrarPlaceholder);

// Turnos preestablecidos: se cargan en el primer espacio disponible.
document.querySelectorAll(".work-preset-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const first = document.getElementById("workShiftName1");
    const second = document.getElementById("workShiftName2");
    const target = first.value.trim() ? second : first;
    const colorTarget = target.id.endsWith("1")
      ? document.getElementById("workShiftColor1")
      : document.getElementById("workShiftColor2");
    target.value = chip.dataset.name.toLocaleLowerCase("es");
    colorTarget.value = chip.dataset.color;
  });
});

// ============================================
// Cargar y mostrar chips de plantillas
// ================================================
// CARGAR PLANTILLAS / TURNOS RÁPIDOS
// ================================================
// ================================================
// CARGAR PLANTILLAS / TURNOS RÁPIDOS
// ================================================
async function loadWorkTemplates() {
  if (!window.currentHouseholdId) return;

  const container = document.getElementById("workTemplatesContainer");
  if (!container) return;

  container.innerHTML = "";

  const ref = collection(db, "households", window.currentHouseholdId, "workShiftTemplates");
  const snap = await getDocs(ref);

  window.workTemplates = [];
  const renderedTemplates = new Set();

  snap.forEach(docSnap => {
    const data = docSnap.data();
    const template = { id: docSnap.id, ...data };
    const uniqueKey = String(data.name || "").trim().toLocaleLowerCase("es");
    // Evita mostrar dos veces plantillas históricas repetidas con el mismo nombre y color.
    if (renderedTemplates.has(uniqueKey)) return;
    renderedTemplates.add(uniqueKey);
    window.workTemplates.push(template);

    const chip = document.createElement("div");
    chip.className = "work-template-chip";
    chip.style.position = "relative";
    chip.style.background = data.color;
    chip.textContent = String(data.name || "turno").toLocaleLowerCase("es");

    // 🔴 IMPORTANTE (para editar)
    chip.dataset.id = template.id;

    // ❌ Botón borrar
    const closeBtn = document.createElement("span");
    closeBtn.textContent = "×";
    closeBtn.style.position = "absolute";
    closeBtn.style.top = "2px";
    closeBtn.style.right = "4px";
    closeBtn.style.cursor = "pointer";
    closeBtn.style.fontWeight = "bold";
    closeBtn.style.color = "#fff";
    closeBtn.style.fontSize = "12px";

    closeBtn.addEventListener("click", async (e) => {
      e.stopPropagation();

      if (!confirm(`¿Seguro que quieres borrar "${template.name}"?`)) return;

      await deleteDoc(doc(db, "households", window.currentHouseholdId, "workShiftTemplates", template.id));
      loadWorkTemplates();
    });

    chip.appendChild(closeBtn);

    // ✔️ Selección
    chip.addEventListener("click", () => toggleTemplate(template, chip));

    container.appendChild(chip);
  });
}


// ================================================
// SELECCIÓN DE PLANTILLAS
// ================================================
function toggleTemplate(template, chip) {
  const index = window.selectedTemplateShifts.findIndex(t => t.id === template.id);

  if (index !== -1) {
    window.selectedTemplateShifts.splice(index, 1);
    chip.classList.remove("selected");
  } else {
    if (window.selectedTemplateShifts.length >= 2) {
      alert("Máximo 2 turnos por día");
      return;
    }
    window.selectedTemplateShifts.push(template);
    chip.classList.add("selected");
  }

  fillInputsFromTemplates();
}


// ================================================
// RELLENAR MODAL AUTOMÁTICAMENTE
// ================================================
function fillInputsFromTemplates() {
  const t1 = window.selectedTemplateShifts[0];
  const t2 = window.selectedTemplateShifts[1];

  document.getElementById("workShiftName1").value = t1?.name?.toLocaleLowerCase("es") || "";
  document.getElementById("workShiftColor1").value = t1?.color || "#000000";

  document.getElementById("workShiftName2").value = t2?.name?.toLocaleLowerCase("es") || "";
  document.getElementById("workShiftColor2").value = t2?.color || "#000000";
}


// ================================================
// EVENTOS (SOLO SE REGISTRAN UNA VEZ)
// ================================================
function initTemplateEvents() {

  // ➕ Nuevo turno
  document.getElementById("addTemplateBtn")?.addEventListener("click", () => {
    window.currentEditingTemplate = null;

    document.getElementById("templateName").value = "";
    document.getElementById("templateColor").value = "#4CAF50";

    document.getElementById("templateModal").classList.remove("hidden");
  });


  // 💾 Guardar (crear o editar)
  document.getElementById("saveTemplateBtn")?.addEventListener("click", async () => {
    const name = document.getElementById("templateName").value.trim().toLocaleLowerCase("es");
    const color = document.getElementById("templateColor").value;

    if (!name) return alert("Pon un nombre");

    let ref;

    if (window.currentEditingTemplate) {
      ref = doc(
        db,
        "households",
        window.currentHouseholdId,
        "workShiftTemplates",
        window.currentEditingTemplate.id
      );
    } else {
      const templatesRef = collection(db, "households", window.currentHouseholdId, "workShiftTemplates");
      const existingTemplates = await getDocs(templatesRef);
      const duplicate = existingTemplates.docs.some(item => {
        const existing = item.data();
        return String(existing.name || "").trim().toLocaleLowerCase("es") === name && String(existing.color || "").toLowerCase() === color.toLowerCase();
      });
      if (duplicate) {
        alert("Ese turno personalizado ya existe.");
        return;
      }
      ref = doc(collection(db, "households", window.currentHouseholdId, "workShiftTemplates"));
    }

    await setDoc(ref, { name, color });

    window.currentEditingTemplate = null;
    document.getElementById("templateModal").classList.add("hidden");

    loadWorkTemplates();
  });

  


  // 🗑️ Borrar desde modal
  document.getElementById("deleteTemplateBtn")?.addEventListener("click", async () => {
    if (!window.currentEditingTemplate) {
      return alert("Selecciona un turno para borrar");
    }

    if (!confirm("¿Seguro que quieres borrar este turno?")) return;

    const ref = doc(
      db,
      "households",
      window.currentHouseholdId,
      "workShiftTemplates",
      window.currentEditingTemplate.id
    );

    await deleteDoc(ref);

    window.currentEditingTemplate = null;
    document.getElementById("templateModal").classList.add("hidden");

    loadWorkTemplates();
  });


  // ❌ Cerrar modal
  document.getElementById("closeTemplateModal")?.addEventListener("click", () => {
    document.getElementById("templateModal").classList.add("hidden");
    window.currentEditingTemplate = null;
  });


  // ✏️ Doble click = editar
  document.addEventListener("dblclick", e => {
    if (!e.target.classList.contains("work-template-chip")) return;

    const templateId = e.target.dataset.id;
    const template = window.workTemplates.find(t => t.id === templateId);

    if (!template) return;

    window.currentEditingTemplate = template;

    document.getElementById("templateName").value = template.name;
    document.getElementById("templateColor").value = template.color;

    document.getElementById("templateModal").classList.remove("hidden");
  });

}


// ================================================
// INIT
// ================================================
document.addEventListener("DOMContentLoaded", () => {
  initTemplateEvents();
  loadWorkTemplates();
});

// ======================================================
// INICIAR CALENDARIO
// ======================================================

// El calendario se inicializa al elegir un miembro, no durante el arranque.
