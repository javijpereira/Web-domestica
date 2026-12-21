console.log("Calendario laboral iniciado");

import { db } from "../firebase.js";
import { doc, setDoc, getDoc, getDocs, deleteDoc, collection } 
from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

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

function contrastTextColor(hex) {
  const value = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(value)) return "#ffffff";
  const channels = [0,2,4].map(i => parseInt(value.slice(i,i+2),16) / 255).map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4));
  const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  return luminance > .48 ? "#263246" : "#ffffff";
}

function formatLocalDate(date){
  const y = date.getFullYear();
  const m = String(date.getMonth()+1).padStart(2,"0");
  const d = String(date.getDate()).padStart(2,"0");
  return `${y}-${m}-${d}`;
}

// ======================================================
// PINTAR DÍA (SEGURO)
// ======================================================

function repaintDay(date) {

  const calendarEl = document.getElementById("workCalendar");
  if(!calendarEl) return;

  const cellEls = calendarEl.querySelectorAll('.fc-daygrid-day[data-date="'+date+'"]');
  const data = window.workDaysCache[date];
  const shifts = Array.from(new Map((data?.shifts || []).map(shift => {
    const key = `${String(shift.name || "").trim().toLocaleLowerCase("es")}|${String(shift.color || "").toLowerCase()}`;
    return [key, shift];
  })).values());

  cellEls.forEach(cell => {

    cell.querySelectorAll('.work-bg, .work-text, .work-note-indicator').forEach(el => el.remove());

    if(!data) return;

    cell.style.position = "relative";

    const bg = document.createElement("div");
    bg.className = "work-bg";
    bg.style.position = "absolute";
    bg.style.inset = "0";
    bg.style.borderRadius = "6px";
    bg.style.zIndex = "0";
    bg.style.pointerEvents = "none";

    const text = document.createElement("div");
    text.className = "work-text";
    text.style.position = "absolute";
    text.style.top = "50%";
    text.style.left = "50%";
    text.style.transform = "translate(-50%, -50%)";
    text.style.width = "100%";
    text.style.fontSize = "7px";
    text.style.fontWeight = "600";
    text.style.textAlign = "center";
    text.style.color = shifts.length === 1 ? contrastTextColor(shifts[0].color) : "#fff";
    text.style.zIndex = "2";
    text.style.pointerEvents = "none";

// Indicador visible para los días que contienen una nota.
    if (data.note) {
      const noteBadge = document.createElement("span");
      noteBadge.className = "work-note-indicator";
      noteBadge.textContent = "📝";
      noteBadge.title = data.note;
      noteBadge.setAttribute("aria-label", "Este día tiene una nota");
      noteBadge.style.position = "absolute";
      noteBadge.style.right = "3px";
      noteBadge.style.bottom = "2px";
      noteBadge.style.fontSize = "11px";
      noteBadge.style.lineHeight = "1";
      noteBadge.style.zIndex = "3";
      noteBadge.style.pointerEvents = "none";
      cell.appendChild(noteBadge);
    }

    if(shifts.length === 1){
  const s = shifts[0];

  bg.style.background = s.color;

  text.innerHTML = String(s.name || "").toLocaleLowerCase("es") + "<br>" +
    "<span style='font-size:10px'>" + 
    (s.start && s.end ? s.start+"-"+s.end : "") +
    "</span>";

    } 
else if(shifts.length === 2){

  bg.style.background =
    "linear-gradient(to bottom,"+
    shifts[0].color+" 50%,"+
    shifts[1].color+" 50%)";

  const textTop = document.createElement("div");
  textTop.className = "work-text";
  textTop.style.position = "absolute";
  textTop.style.top = "25%";
  textTop.style.left = "50%";
  textTop.style.transform = "translate(-50%, -50%)";
  textTop.style.right = "2px";
  textTop.style.fontSize = "7px";
  textTop.style.fontWeight = "600";
  textTop.style.textAlign = "center";
  textTop.style.color = contrastTextColor(shifts[0].color);
  textTop.style.zIndex = "2";
  textTop.style.pointerEvents = "none";

  textTop.textContent = String(shifts[0].name || "").toLocaleLowerCase("es");

  const textBottom = document.createElement("div");
  textBottom.className = "work-text";
  textBottom.style.position = "absolute";
  textBottom.style.bottom = "2px";
  textBottom.style.top = "75%";
  textBottom.style.left = "50%";
  textBottom.style.transform = "translate(-50%, -50%)";
  textBottom.style.fontSize = "7px";
  textBottom.style.fontWeight = "600";
  textBottom.style.textAlign = "center";
  textBottom.style.color = contrastTextColor(shifts[1].color);
  textBottom.style.zIndex = "2";
  textBottom.style.pointerEvents = "none";

  textBottom.textContent = String(shifts[1].name || "").toLocaleLowerCase("es");

  cell.appendChild(bg);
  cell.appendChild(textTop);
  cell.appendChild(textBottom);

  return;
}
   

    if (!shifts.length && data.note) {
      bg.style.background = "rgba(100, 116, 139, 0.18)";
      text.textContent = "📝 NOTA";
      text.style.color = "var(--text-color, #334155)";
      text.style.fontSize = "9px";
    }

    cell.appendChild(bg);
    cell.appendChild(text);

  });

}

// ======================================================
// INICIAR CALENDARIO
// ======================================================

function initWorkCalendar(){
  const calendarEl = document.getElementById("workCalendar");
  if(!calendarEl) return;

  window.workCalendar = new FullCalendar.Calendar(calendarEl,{
    initialView:"dayGridMonth",
    locale:"es",
    firstDay:1,
    height:"auto",
    headerToolbar: {
  left: "today",
  center: "title",
  right: "prev,next"
},
    selectable:true,
    selectMirror:true,
    editable:true,
   

    select:function(info){
      if(!window.selectedWorkMember){
        alert("Selecciona un miembro");
        return;
      }

      const start = new Date(info.startStr);
      const end = new Date(info.endStr);
      const days = [];

      while(start < end){
        days.push(formatLocalDate(start));
        start.setDate(start.getDate()+1);
      }

      window.selectedRange = days;
      const selectedDate = document.getElementById("workSelectedDate");
      if(selectedDate) selectedDate.textContent = days.length+" días seleccionados";

      openDayModal(days[0]).catch(error => {
        console.error("Error al abrir el editor laboral:", error);
        alert("No se ha podido abrir el editor del turno. Comprueba la conexión e inténtalo de nuevo.");
      });
    },

    // La apertura del editor se gestiona mediante delegación de clic
    // en el contenedor (más robusta en móviles y al repintar las celdas).

  dayCellDidMount:function(info){

  const calendarEl = document.getElementById("workCalendar");
  if(!calendarEl.contains(info.el)) return;

  const date = formatLocalDate(info.date);

  if(window.workDaysCache[date]){
    repaintDay(date);
  }

},

datesSet: function(){
  if(!window.selectedWorkMember) return;

  const cells = document.querySelectorAll('#workCalendar .fc-daygrid-day');

  cells.forEach(cell=>{
    const date = cell.getAttribute("data-date");
    repaintDay(date);
  });
}
  });

  // Delegación de eventos: el clic funciona aunque FullCalendar vuelva a
  // crear las celdas al cambiar de mes o al actualizar el calendario.
  if (!calendarEl.dataset.workClickBound) {
    calendarEl.dataset.workClickBound = "true";
    calendarEl.addEventListener("click", (event) => {
      const cell = event.target.closest(".fc-daygrid-day[data-date]");
      if (!cell || !calendarEl.contains(cell)) return;

      if (!window.selectedWorkMember) {
        alert("Selecciona primero un miembro de la familia.");
        return;
      }

      const dateStr = cell.getAttribute("data-date");
      if (!dateStr) return;

      window.selectedRange = [dateStr];
      const selectedDate = document.getElementById("workSelectedDate");
      if (selectedDate) selectedDate.textContent = dateStr;

      openDayModal(dateStr).catch(error => {
        console.error("Error al abrir el editor laboral:", error);
        alert("No se ha podido abrir el editor: " + (error?.message || "error desconocido"));
      });
    });
  }

  window.workCalendar.render();

  // 🔥 FIX 1: evitar congelación al entrar
  if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
}

// ======================================================
// CARGAR TURNOS DE UN MIEMBRO
// ======================================================

window.loadWorkDaysForMember = async function(memberId){

  window.workDaysCache = {};

  const daysRef = collection(
    db,
    "households",
    window.currentHouseholdId,
    "workSchedules",
    memberId,
    "days"
  );

  const snap = await getDocs(daysRef);

  snap.forEach(docSnap => {
    window.workDaysCache[docSnap.id] = docSnap.data();
  });

  Object.keys(window.workDaysCache).forEach(date => repaintDay(date));

  // 🔥 FIX 2: evitar mezcla de turnos
  if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
}

// ======================================================
// MODAL
// ======================================================

async function openDayModal(dateStr){
  const modal = document.getElementById("workDayModal");
  const name1 = document.getElementById("workShiftName1");
  const name2 = document.getElementById("workShiftName2");
  const color1 = document.getElementById("workShiftColor1");
  const color2 = document.getElementById("workShiftColor2");
  const noteInput = document.getElementById("workDayNote");

  if (!modal || !name1 || !name2 || !color1 || !color2 || !noteInput) {
    throw new Error("Faltan elementos del editor de jornada en index.html");
  }
  if (!window.selectedWorkMember) {
    throw new Error("No hay ningún miembro de la familia seleccionado.");
  }
  if (!window.currentHouseholdId) {
    throw new Error("La sesión todavía no ha identificado el hogar familiar. Cierra y vuelve a entrar en la aplicación.");
  }

  // Abrir el editor antes de consultar Firebase para que el clic siempre tenga respuesta.
  const selectedDate = document.getElementById("workSelectedDate");
  if (selectedDate) selectedDate.textContent = dateStr;
  name1.value = "";
  name2.value = "";
  color1.value = "#4CAF50";
  color2.value = "#2196F3";
  noteInput.value = "";
  window.selectedTemplateShifts = [];
  document.querySelectorAll(".work-template-chip.selected").forEach(chip => chip.classList.remove("selected"));
  modal.classList.remove("hidden");

  const dayRef = doc(
    db,
    "households",
    window.currentHouseholdId,
    "workSchedules",
    window.selectedWorkMember,
    "days",
    dateStr
  );

  try {
    const snap = await getDoc(dayRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data.shifts && data.shifts[0]) {
        const shift = data.shifts[0];
        name1.value = shift.name || "";
        color1.value = shift.color || "#4CAF50";
      }
      if (data.shifts && data.shifts[1]) {
        const shift = data.shifts[1];
        name2.value = shift.name || "";
        color2.value = shift.color || "#2196F3";
      }
      noteInput.value = data.note || "";
    }
  } catch (error) {
    console.warn("No se pudo recuperar el turno guardado para " + dateStr, error);
  }

  try {
    await loadWorkTemplates();
  } catch (error) {
    console.warn("No se pudieron cargar los turnos personalizados:", error);
  }
}

// ======================================================
// GUARDAR
// ======================================================

document.getElementById("saveWorkDayBtn")?.addEventListener("click", async ()=>{
  if(!window.selectedWorkMember) return;

  

  const shift1 = {
    name: document.getElementById("workShiftName1").value.trim(),
    color: document.getElementById("workShiftColor1").value
  };

  const shift2 = {
    name: document.getElementById("workShiftName2").value.trim(),
    color: document.getElementById("workShiftColor2").value
  };

  const shifts = [];
  if(shift1.name) shifts.push({...shift1, name: shift1.name.toLocaleLowerCase("es")});
  if(shift2.name && !(shift1.name && shift1.name.toLocaleLowerCase("es") === shift2.name.toLocaleLowerCase("es") && shift1.color === shift2.color)) shifts.push({...shift2, name: shift2.name.toLocaleLowerCase("es")});
  const note = document.getElementById("workDayNote").value.trim();
  if(shifts.length === 0 && !note){
    alert("Selecciona al menos un turno o escribe una nota.");
    return;
  }

  for(const date of window.selectedRange){
    const dayRef = doc(
      db,
      "households",
      window.currentHouseholdId,
      "workSchedules",
      window.selectedWorkMember,
      "days",
      date
    );
    const dataToSave = { shifts, note, updatedAt: new Date().toISOString() };
    await setDoc(dayRef, dataToSave);
    window.workDaysCache[date] = dataToSave;
    repaintDay(date);
  }

  document.getElementById("workDayModal").classList.add("hidden");
  window.dispatchEvent(new CustomEvent("micasa:work-updated"));

  // 🔥 FIX 3: asegurar repintado correcto
  if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
});

// ======================================================
// CANCELAR
// ======================================================

document.getElementById("cancelWorkDayBtn")?.addEventListener("click", ()=>{
  window.selectedRange = [];
  document.getElementById("workDayModal").classList.add("hidden");
});

// ======================================================
// ELIMINAR DIA
// ======================================================

document.getElementById("deleteWorkShiftBtn")?.addEventListener("click", async ()=>{
  for(const date of window.selectedRange){
    await deleteDoc(doc(
      db,
      "households",
      window.currentHouseholdId,
      "workSchedules",
      window.selectedWorkMember,
      "days",
      date
    ));
    delete window.workDaysCache[date];
    repaintDay(date);
  }

  document.getElementById("workDayModal").classList.add("hidden");
  window.dispatchEvent(new CustomEvent("micasa:work-updated"));

  if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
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
  document.getElementById("workCalendar").classList.toggle("hidden", !hasMember);
}

// Llamar cuando cambie el miembro
document.getElementById("workMemberSelect")?.addEventListener("change", async (e)=>{
  window.selectedWorkMember = e.target.value;
  window.selectedRange = [];
  window.workDaysCache = {};

  mostrarPlaceholder();
  const selectedOption = e.target.options[e.target.selectedIndex];
  if(activeMemberName) activeMemberName.textContent = selectedOption?.textContent || "";

  if(window.selectedWorkMember){
    await loadWorkDaysForMember(window.selectedWorkMember);

    // Repintar celdas
    document.querySelectorAll('.fc-daygrid-day').forEach(cell => {
      const date = cell.getAttribute('data-date');
      repaintDay(date);
    });

    if(window.workCalendar) setTimeout(() => window.workCalendar.updateSize(), 80);
  }
});

document.getElementById("backToWorkMembers")?.addEventListener("click", () => {
  window.selectedWorkMember = null;
  window.selectedRange = [];
  document.getElementById("workMemberSelect").value = "";
  window.workDaysCache = {};
  mostrarPlaceholder();
});

// Llamar al iniciar calendario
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

document.addEventListener("DOMContentLoaded", ()=>initWorkCalendar());
