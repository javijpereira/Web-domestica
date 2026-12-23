import { db } from "../firebase.js";
import { subscribeHouseholdEvents, getEventsState, startHouseholdEvents } from "./events-store.js";
import {
  collection, doc, getDoc, getDocs, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
let activeHousehold = null;
let stopTasks = null;
let memberCache = [];
let memberCacheHousehold = null;
let memberLoadVersion = 0;
window.micasaGetFamilyMembers = householdId => memberCacheHousehold === householdId ? memberCache : null;

const avatarEmoji = {
  padre1: "👨", madre1: "👩", nino1: "👦", nina1: "👧",
  abuelo1: "👴", abuela1: "👵", mascota1: "🐾"
};
const roleLabel = { padre: "Padre", madre: "Madre", hijo: "Hijo/a", invitado: "Invitado" };
const dayKey = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
function mondayKey(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = d.getDay() || 7;
  d.setDate(d.getDate() - weekday + 1);
  return localDateKey(d);
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}

document.addEventListener("click", event => {
  const opener = event.target.closest("[data-open-screen]");
  if (opener) window.micasaNavigateTo?.(opener.dataset.openScreen);
});

window.addEventListener("micasa:menu-updated", () => { if (activeHousehold) loadTodayMeals(); });
window.addEventListener("micasa:work-updated", () => { if (activeHousehold) { loadTodayWork(activeHousehold); loadWorkNotes(activeHousehold); } });
window.addEventListener("micasa:profiles-updated", async () => {
  if (!activeHousehold) return;
  await loadFamilyMembers(activeHousehold);
  await Promise.all([loadTodayWork(activeHousehold), loadWorkNotes(activeHousehold)]);
});

window.addEventListener("micasa:household-ready", event => {
  const householdId = event.detail?.householdId || window.currentHouseholdId;
  if (!householdId) return;
  activeHousehold = householdId;
  startDashboard(householdId, event.detail).catch(err => console.error("No se pudo cargar Hoy en casa:", err));
});
window.addEventListener("micasa:household-cleared", () => {
  activeHousehold = memberCacheHousehold = null;
  memberCache = [];
  ++memberLoadVersion;
  if (stopTasks) stopTasks();
  stopTasks = null;
  $("homeTasks").replaceChildren();
  $("dashboardFamilyProfiles").replaceChildren();
  $("familyProfilesGrid").replaceChildren();
  $("workMemberCards").replaceChildren();
  $("todayFamilyWork").innerHTML='<p class="hub-empty">Cargando turnos…</p>';
  $("homeWorkNotes").innerHTML='<li class="hub-empty">Cargando notas…</li>';
  $("todayMeals").innerHTML='<p class="hub-empty">Cargando menú…</p>';
  $("dashboardShoppingSummary").innerHTML='<strong>—</strong><span>productos pendientes</span>';
});

async function startDashboard(householdId, session = {}) {
  if (stopTasks) stopTasks();
  const now = new Date();
  $("hubDate").textContent = now.toLocaleDateString("es-ES", {weekday:"long",day:"numeric",month:"long"});
  // Las suscripciones y el menú no esperan a las lecturas de los demás módulos.
  subscribeTasks(householdId);
  const mealsPromise=loadTodayMeals();
  await loadFamilyMembers(householdId,session);
  if(activeHousehold!==householdId)return;
  await Promise.all([mealsPromise,loadTodayWork(householdId),loadWorkNotes(householdId)]);
}

async function loadFamilyMembers(householdId, session = {}) {
  const version=++memberLoadVersion;
  const memberMap = session.members || (await getDoc(doc(db,"households",householdId))).data()?.members || {};
  const profiles = await Promise.all(Object.keys(memberMap).map(async uid => {
    try {
      if (uid===session.userId && session.profile) return {...session.profile,uid};
      const snapshot=await getDoc(doc(db,"users",uid));
      return snapshot.exists()?{...snapshot.data(),uid}:null;
    } catch (error) { console.warn("No se pudo leer perfil",uid,error); return null; }
  }));
  if(version!==memberLoadVersion||activeHousehold!==householdId)return;
  memberCache=profiles.filter(Boolean);
  memberCacheHousehold=householdId;
  populateWorkMemberSelect(memberCache);
  renderProfiles(memberCache);
}

function populateWorkMemberSelect(members) {
  const select = $("workMemberSelect");
  if (!select) return;
  const previous = select.value || window.selectedWorkMember || "";
  select.replaceChildren(new Option("Seleccionar miembro", ""));
  members.forEach(member => {
    const option = new Option(member.name || member.displayName || "Miembro", member.uid);
    select.add(option);
  });
  const stillExists = members.some(member => member.uid === previous);
  if (stillExists) {
    select.value = previous;
    window.selectedWorkMember = previous;
    if (typeof window.loadWorkDaysForMember === "function") {
      window.loadWorkDaysForMember(previous).catch(err => console.warn("No se pudieron restaurar los turnos:", err));
    }
  } else {
    select.value = "";
    if (window.selectedWorkMember) select.dispatchEvent(new Event("change", {bubbles:true}));
  }
  select.disabled = members.length === 0;
  select.setAttribute("aria-label", "Seleccionar miembro de la familia para consultar su calendario laboral");
  const cards = $("workMemberCards");
  if (cards) {
    cards.innerHTML = members.length ? members.map(member => {
      const name = escapeHTML(member.name || member.displayName || "Miembro");
      const avatar = avatarEmoji[member.avatar] || "👤";
      return `<button type="button" class="work-member-card" data-work-member="${escapeHTML(member.uid)}"><span class="work-member-avatar">${avatar}</span><span class="work-member-card-name">${name}</span><span class="work-member-card-caption"><i class="material-icons" aria-hidden="true">calendar_month</i> Ver calendario</span></button>`;
    }).join("") : '<p class="hub-empty">Aún no hay miembros en este hogar.</p>';
  }
}

function renderProfiles(members) {
  const compact = $("dashboardFamilyProfiles");
  const full = $("familyProfilesGrid");
  if (!members.length) {
    if (compact) compact.innerHTML = '<p class="hub-empty">Aún no hay miembros para mostrar.</p>';
    if (full) full.innerHTML = '<p class="hub-empty">Invita a tu familia para empezar.</p>';
    return;
  }
  const markup = members.map(member => {
    const name = escapeHTML(member.name || "Miembro");
    const role = escapeHTML(roleLabel[member.role] || "Familia");
    const avatar = avatarEmoji[member.avatar] || "🙂";
    return `<button class="family-profile-chip" data-profile-uid="${escapeHTML(member.uid)}"><span class="profile-avatar">${avatar}</span><span class="profile-chip-copy"><strong>${name}</strong><small>${role}</small></span><span class="profile-chevron">›</span></button>`;
  }).join("");
  if (compact) compact.innerHTML = markup;
  if (full) full.innerHTML = members.map(member => {
    const name = escapeHTML(member.name || "Miembro");
    const role = escapeHTML(roleLabel[member.role] || "Familia");
    const avatar = avatarEmoji[member.avatar] || "🙂";
    return `<button class="family-profile-card" data-profile-uid="${escapeHTML(member.uid)}"><span class="family-profile-avatar">${avatar}</span><span class="family-profile-name">${name}</span><span class="family-profile-role">${role}</span><span class="family-profile-open">Ver perfil <b>→</b></span></button>`;
  }).join("");
}

document.addEventListener("click", (event) => {
  const profile = event.target.closest("[data-profile-uid]");
  if (profile) window.openFamilyProfile?.(profile.dataset.profileUid);
});

document.addEventListener("click", (event) => {
  const card = event.target.closest("[data-work-member]");
  if (!card) return;
  const select = $("workMemberSelect");
  if (!select) return;
  select.value = card.dataset.workMember;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

async function loadTodayMeals(householdId = activeHousehold) {
  const target = $("todayMeals");
  if (!target) return;

  if (!householdId) {
    target.innerHTML = '<p class="hub-empty">No hay un hogar activo.</p>';
    return;
  }

  const requestedHousehold = householdId;
  const date = new Date();
  const key = dayKey[date.getDay()];

  try {
    const weekId = mondayKey(date);

    // Leer exclusivamente el menú de la familia activa
    const menuRef = doc(
      db,
      "households",
      requestedHousehold,
      "menus",
      weekId
    );

    const menuSnap = await getDoc(menuRef);

    // Evitar mostrar datos de otra familia
    if (requestedHousehold !== activeHousehold) return;

    const menu = menuSnap.exists()
      ? (menuSnap.data()[key] || {})
      : {};

    const lunch = menu.lunch || "Sin comida planificada";
    const dinner = menu.dinner || "Sin cena planificada";

    const foodIcon = (name, type) => {
      const t = String(name).toLocaleLowerCase("es-ES");

if (/sin .*planificad/.test(t)) return type === "lunch" ? "🍽️" : "🌙";
      if (/ensalada|gazpacho|salmorejo|verdura|espinaca|tomate|aguacate/.test(t)) return "🥗";
      if (/pasta|espagueti|macarr|lasaña|fideo/.test(t)) return "🍝";
      if (/arroz|paella|risotto/.test(t)) return "🍚";
      if (/pollo|pavo|alitas|nugget/.test(t)) return "🍗";
      if (/ternera|cerdo|carne|alb[oó]ndiga|hamburguesa|chorizo/.test(t)) return "🥩";
      if (/pescado|merluza|salm[oó]n|bacalao|at[uú]n|gamba|marisco|pulpo|lubina|dorada/.test(t)) return "🐟";
      if (/lenteja|garbanzo|jud[ií]a|potaje|cocido/.test(t)) return "🥘";
      if (/pizza|empanada|tarta salada/.test(t)) return "🍕";
      if (/tortilla|huevo|revuelto|omelet/.test(t)) return "🍳";
      if (/sopa|crema|pur[eé]/.test(t)) return "🥣";
      if (/bocadillo|s[aá]ndwich|tosta|tostada/.test(t)) return "🥪";
      if (/fruta|yogur|postre|bizcocho|flan/.test(t)) return "🍓";
      return type === "lunch" ? "🍲" : "🥙";
    };

    target.innerHTML = `
      <div class="hub-meal-row">
        <span>${foodIcon(lunch, "lunch")}</span>
        <div>
          <small>COMIDA</small>
          <strong>${escapeHTML(lunch)}</strong>
        </div>
      </div>

      <div class="hub-meal-row">
        <span>${foodIcon(dinner, "dinner")}</span>
        <div>
          <small>CENA</small>
          <strong>${escapeHTML(dinner)}</strong>
        </div>
      </div>
    `;

  } catch (err) {
    console.error("Error cargando menú:", err);

    if (requestedHousehold === activeHousehold) {
      target.innerHTML =
        '<p class="hub-empty">No se ha podido cargar el menú de hoy.</p>';
    }
  }
}

async function loadTodayWork(householdId) {
  const target = $("todayFamilyWork");
  if (!target) return;
  const dateKey = localDateKey();
  if (!memberCache.length) {
    target.innerHTML = '<p class="hub-empty">No hay perfiles familiares.</p>';
    return;
  }
  const rows = await Promise.all(memberCache.map(async member => {
    try {
      const daySnap = await getDoc(doc(db, "households", householdId, "workSchedules", member.uid, "days", dateKey));
      const shifts = daySnap.exists() ? daySnap.data().shifts || [] : [];
      return { member, shifts };
    } catch (err) { return { member, shifts: [], error: true }; }
  }));
  if (householdId !== activeHousehold) return;
  target.innerHTML = rows.map(({member, shifts, error}) => {
    const name = escapeHTML(member.name || "Miembro");
    const label = error ? "No disponible" : shifts.length ? shifts.map(s => escapeHTML(s.name || "Turno")).join(" + ") : "Sin turno registrado";
    const times = shifts.map(s => s.start && s.end ? `${escapeHTML(s.start)}–${escapeHTML(s.end)}` : "").filter(Boolean).join(" · ");
    return `<div class="hub-work-row"><span class="hub-work-avatar">${avatarEmoji[member.avatar] || "🙂"}</span><div><strong>${name}</strong><small>${label}${times ? ` · ${times}` : ""}</small></div><i class="${shifts.length ? "is-working" : "is-free"}"></i></div>`;
  }).join("");
}

async function loadWorkNotes(householdId) {
  const target = $("homeWorkNotes");
  if (!target) return;
  if (!memberCache.length) {
    target.innerHTML = '<li class="hub-empty">No hay notas laborales.</li>';
    return;
  }
  try {
    const today = localDateKey();
    const allNotes = [];
    await Promise.all(memberCache.map(async member => {
      const daysRef = collection(db, "households", householdId, "workSchedules", member.uid, "days");
      const snap = await getDocs(daysRef);
      snap.forEach(dayDoc => {
        const data = dayDoc.data();
        if (data.note && String(data.note).trim() && dayDoc.id >= today) {
          allNotes.push({ date: dayDoc.id, note: data.note, member: member.name || member.displayName || "Miembro" });
        }
      });
    }));
    if (householdId !== activeHousehold) return;
    allNotes.sort((a,b) => a.date.localeCompare(b.date));
    target.innerHTML = allNotes.length ? allNotes.slice(0,12).map(item => {
      const date = new Date(`${item.date}T00:00:00`).toLocaleDateString("es-ES", {day:"numeric", month:"short", year:"numeric"});
      return `<li class="dashboard-work-note"><time>${escapeHTML(date)}</time><strong>${escapeHTML(item.member)}</strong><span>${escapeHTML(item.note)}</span></li>`;
    }).join("") : '<li class="hub-empty">No hay notas laborales próximas.</li>';
  } catch (err) {
    console.warn("No se pudieron cargar las notas laborales:", err);
    target.innerHTML = '<li class="hub-empty">No se han podido cargar las notas.</li>';
  }
}

// Carrusel nativo: no se interceptan los gestos táctiles de Safari/iOS.
const carousels = ["homeTodayEvents","homeWeekEvents","homeTasks"].map(id => ({
  id, list:$(id), controls:document.querySelector(`[data-carousel-controls="${id}"]`),
  hash:null, frame:0
}));

function visibleEventIndex(list, cards) {
  let index=0, distance=Infinity;
  for(let i=0;i<cards.length;i++){
    const delta=Math.abs(cards[i].offsetLeft-cards[0].offsetLeft-list.scrollLeft);
    if(delta<distance){index=i;distance=delta;}
  }
  return index;
}
function updateCarouselControls(carousel) {
  const {list,controls}=carousel;
  const cards=[...list.querySelectorAll(".dashboard-event-slide")];
  const max=list.scrollWidth-list.clientWidth;
  const overflow=cards.length>1&&max>3;
  controls.classList.toggle("hidden",!overflow);
  if(!overflow)return;
  controls.querySelector('[data-carousel-step="-1"]').disabled=list.scrollLeft<=3;
  controls.querySelector('[data-carousel-step="1"]').disabled=list.scrollLeft>=max-3;
  const index=list.scrollLeft>=max-3?cards.length-1:visibleEventIndex(list,cards);
  controls.querySelector(".carousel-position").textContent=`${index+1}/${cards.length}`;
}
for(const carousel of carousels){
  const {list,controls}=carousel;
  const queue=()=>{
    if(carousel.frame)return;
    carousel.frame=requestAnimationFrame(()=>{carousel.frame=0;updateCarouselControls(carousel);});
  };
  list.addEventListener("scroll",queue,{passive:true});
  controls.addEventListener("click",event=>{
    const button=event.target.closest("[data-carousel-step]");
    if(!button)return;
    const cards=[...list.querySelectorAll(".dashboard-event-slide")];
    const distance=cards.length>1?cards[1].offsetLeft-cards[0].offsetLeft:list.clientWidth;
    list.scrollBy({left:Number(button.dataset.carouselStep)*distance,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  });
  list.addEventListener("click", event => {
    const button=event.target.closest("[data-dashboard-event-id]");
    if(event.target.closest("[data-dashboard-task]")) window.micasaNavigateTo?.("tasksSection");
    if(button) window.dispatchEvent(new CustomEvent("micasa:open-event",{detail:{id:button.dataset.dashboardEventId}}));
    if(event.target.closest("[data-retry-events]") && window.currentHouseholdId) startHouseholdEvents(window.currentHouseholdId,{retry:true});
  });
  if(typeof ResizeObserver!=="undefined") new ResizeObserver(queue).observe(list);
  else window.addEventListener("resize",queue,{passive:true});
}
function eventCard(event) {
  const dateLabel=new Date(event.date+"T00:00:00").toLocaleDateString("es-ES",{weekday:"short",day:"numeric",month:"short"});
  const title=event.shortTitle||event.description||"Evento";
  const color=/^#[0-9a-f]{6}$/i.test(event.color || "")?event.color:"#6b8fc5";
  return `<li class="dashboard-event-slide" style="--event-color:${color}">
    <button type="button" class="dashboard-event-open" data-dashboard-event-id="${escapeHTML(event.id)}">
      <div class="dashboard-event-date"><span>${escapeHTML(dateLabel)}</span><strong>${escapeHTML(event.time || "Sin hora")}</strong></div>
      <div class="dashboard-event-description"><strong>${escapeHTML(title)}</strong>${event.description&&event.shortTitle?`<p>${escapeHTML(event.description)}</p>`:""}</div>
    </button>
  </li>`;
}
function paintDashboardEvents(state) {
  const today=localDateKey();
  const weekEnd=new Date();weekEnd.setHours(0,0,0,0);
  weekEnd.setDate(weekEnd.getDate()+(7-(weekEnd.getDay()||7)));
  const end=localDateKey(weekEnd);
  const groups=[state.events.filter(event=>event.date===today),state.events.filter(event=>event.date>today&&event.date<=end)];
  carousels.slice(0,2).forEach((carousel,index)=>{
    const {list}=carousel, events=groups[index];
    const loading=state.status==="loading"||state.status==="idle";
    const hash=JSON.stringify([state.householdId,state.status,events]);
    if(hash===carousel.hash)return;
    const previousPosition=list.scrollLeft;
    const previousHousehold=carousel.householdId;
    carousel.hash=hash;carousel.householdId=state.householdId;
    list.setAttribute("aria-busy",String(loading));
    list.classList.toggle("is-single",events.length<=1);
    if(loading && !events.length){
      list.innerHTML='<li class="dashboard-event-loading" role="status"><span class="event-loading-line"></span><span class="event-loading-line short"></span><span class="event-loading-caption">Cargando eventos…</span></li>';
    }else if(state.status==="error"&&!events.length){
      list.innerHTML='<li class="dashboard-event-empty">No se han podido cargar los eventos. <button type="button" data-retry-events>Reintentar</button></li>';
    }else if(events.length){
      list.innerHTML=events.map(eventCard).join("");
    }else{
      list.innerHTML=`<li class="dashboard-event-empty">${index===0?"No hay eventos para hoy.":"No hay más eventos esta semana."}</li>`;
    }
    list.scrollLeft=previousHousehold===state.householdId?previousPosition:0;
    requestAnimationFrame(()=>updateCarouselControls(carousel));
  });
}
subscribeHouseholdEvents(paintDashboardEvents);
// Si la aplicación permanece abierta al cambiar el día, recalcula las fechas sin otra lectura.
document.addEventListener("visibilitychange",()=>{if(!document.hidden)paintDashboardEvents(getEventsState());});

function subscribeTasks(householdId) {
  const target = $("homeTasks");
  if (!target) return;
  stopTasks = onSnapshot(collection(db, "households", householdId, "tasks"), snapshot => {
    if (householdId !== activeHousehold) return;
    const tasks = snapshot.docs.map(d => d.data()).filter(task => !task.completed);
    const pos=target.scrollLeft;
    target.setAttribute("aria-busy","false");
    target.classList.toggle("is-single",tasks.length<=1);
    target.innerHTML = tasks.length ? tasks.map(task => `<li class="dashboard-event-slide task-slide"><button type="button" class="dashboard-event-open" data-dashboard-task><span class="task-state">Pendiente</span><div class="dashboard-event-description"><strong>${escapeHTML(task.title || "Tarea pendiente")}</strong></div></button></li>`).join("") : '<li class="dashboard-event-empty">Todo al día. ¡Buen trabajo!</li>';
    target.scrollLeft=pos;
    requestAnimationFrame(()=>updateCarouselControls(carousels[2]));
  },()=>{if(householdId===activeHousehold){target.setAttribute("aria-busy","false");target.innerHTML='<li class="dashboard-event-empty">No se han podido cargar las tareas.</li>';updateCarouselControls(carousels[2]);}});
}

