// ======================================================
//  AUTH + NAVEGACIÓN + CALENDARIO + COMPRAS + NOTAS
// ======================================================

import { auth, db } from "../firebase.js";
import { spanishCalendar, localDateKey } from "./calendar-ui.js";
import { startHouseholdEvents, resetHouseholdEvents, getEventsState, subscribeHouseholdEvents } from "./events-store.js";
import { productLineTotal, summarizeProducts, compareProducts } from "./shopping-ticket.js";
window.db = db;
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  orderBy,
  deleteField,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

import 
{ sendPasswordResetEmail 

} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const forgotPasswordLink = document.getElementById("forgotPasswordLink");
const resetModal = document.getElementById("resetModal");
const resetEmail = document.getElementById("resetEmail");
const sendResetBtn = document.getElementById("sendResetBtn");
const closeResetModal = document.getElementById("closeResetModal");

// Abrir modal
forgotPasswordLink.addEventListener("click", () => {
  resetModal.classList.remove("hidden");
});

// Cerrar modal
closeResetModal.addEventListener("click", () => {
  resetModal.classList.add("hidden");
});

// Enviar email de reseteo
sendResetBtn.addEventListener("click", async () => {
  const email = resetEmail.value.trim();

  if (!email) {
    alert("Introduce tu correo.");
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);
    alert("Se ha enviado un enlace para restablecer tu contraseña.");
    resetModal.classList.add("hidden");
    resetEmail.value = "";
  } catch (err) {
    alert("Error: " + err.message);
  }
});


document.addEventListener("DOMContentLoaded", () => {

  // ===============================
// AVATARES SVG (SIN IMÁGENES)
// ===============================
const AVATARS = {
padre1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="4" fill="#8E9AAF"/>
  <rect x="6" y="13" width="12" height="8" rx="4" fill="#4C5C68"/>
</svg>
`,

madre1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="4" fill="#F4A9C4"/>
  <rect x="6" y="13" width="12" height="8" rx="4" fill="#C06C84"/>
</svg>
`,

nino1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="3.5" fill="#F2DDA4"/>
  <rect x="7" y="13" width="10" height="7" rx="3.5" fill="#81B29A"/>
</svg>
`,

nina1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="3.5" fill="#F7C5A8"/>
  <rect x="7" y="13" width="10" height="7" rx="3.5" fill="#E9C46A"/>
</svg>
`,

abuelo1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="4" fill="#D3D3D3"/>
  <rect x="6" y="13" width="12" height="8" rx="4" fill="#6C757D"/>
</svg>
`,

abuela1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="8" r="4" fill="#E8D4C8"/>
  <rect x="6" y="13" width="12" height="8" rx="4" fill="#9A8C98"/>
</svg>
`,

mascota1: `
<svg width="48" height="48" viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="10" r="4" fill="#A47148"/>
  <circle cx="10" cy="8" r="1" fill="#5C3D2E"/>
  <circle cx="14" cy="8" r="1" fill="#5C3D2E"/>
  <rect x="8" y="14" width="8" height="5" rx="2.5" fill="#8D6E63"/>
</svg>
`,

};


  window.currentHouseholdId = null;

  let currentUserNameValue = "";
  let unsubscribeTasks = null;


  // ======================================================
  //  ELEMENTOS DOM
  // ======================================================
  const authScreen = document.getElementById("authScreen");
  const loginBox = document.getElementById("loginBox");
  const registerForm = document.getElementById("registerForm");
  const joinForm = document.getElementById("joinForm");
  const app = document.getElementById("app");
  const appHeader = document.getElementById("appHeader");

  const homeName = document.getElementById("homeName");
  const currentUserName = document.getElementById("currentUserName");
 

  // LOGIN
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");

  // REGISTRO
  const nameInput = document.getElementById("name");
  const regEmailInput = document.getElementById("regEmail");
  const regPasswordInput = document.getElementById("regPassword");
  const registerBtn = document.getElementById("registerBtn");

  // UNIRSE
  const joinNameInput = document.getElementById("joinName");
  const joinEmailInput = document.getElementById("joinEmail");
  const joinPasswordInput = document.getElementById("joinPassword");
  const inviteCodeInput = document.getElementById("inviteCode");
  const joinHouseholdBtn = document.getElementById("joinHouseholdBtn");

  // INVITACIONES
  const inviteBtnInside = document.getElementById("inviteBtnFamily");

  const inviteModal = document.getElementById("inviteModal");
  const inviteCodeBox = document.getElementById("inviteCodeBox");
  const closeInviteModal = document.getElementById("closeInviteModal");

  // BOTONES DE FORMULARIOS (FALTABAN)
  const showRegisterBtn = document.getElementById("showRegisterBtn");
  const showJoinBtn = document.getElementById("showJoinBtn");
  const backFromRegister = document.getElementById("backFromRegister");
  const backFromJoin = document.getElementById("backFromJoin");

     const avatarSelect = document.getElementById("profileAvatar");
const avatarPreview = document.getElementById("profileAvatarPreview");

avatarSelect.addEventListener("change", (e) => {
  avatarPreview.src = `img/avatars/${e.target.value}.png`;
});

  // PANTALLAS
  const screens = {
    home: document.getElementById("homeScreen"),
    calendar: document.getElementById("calendarScreen"),
    compra: document.getElementById("compraScreen"),
    notes: document.getElementById("notesScreen"),
  };

// ===============================
// RENOMBRAR HOGAR (VERSIÓN FINAL)
// ===============================

const renameModal = document.getElementById("renameModal");
const newHouseNameInput = document.getElementById("newHouseName");
const saveHouseNameBtn = document.getElementById("saveHouseNameBtn");
const closeRenameModal = document.getElementById("closeRenameModal");
const houseNameText = document.getElementById("houseNameText");

// Abrir modal al pulsar el nombre del hogar
homeName.addEventListener("click", async () => {
  const snap = await getDoc(doc(db, "households", currentHouseholdId));

  // Solo el dueño puede renombrar
  if (snap.data().owner !== auth.currentUser.uid) {
    alert("Solo el creador del hogar puede cambiar el nombre.");
    return;
  }

  renameModal.classList.remove("hidden");
});

// Guardar nuevo nombre
saveHouseNameBtn.addEventListener("click", async () => {
  const newName = newHouseNameInput.value.trim();
  if (!newName) return alert("Introduce un nombre válido.");

  await updateDoc(doc(db, "households", currentHouseholdId), {
    name: newName
  });

  houseNameText.textContent = newName;
  renameModal.classList.add("hidden");
  newHouseNameInput.value = "";
});

// Cerrar modal
closeRenameModal.addEventListener("click", () => {
  renameModal.classList.add("hidden");
});


function updateWelcomeBlock() {
  const welcomeText = document.getElementById("welcomeText");
  const dateTime = document.getElementById("dateTime");
  const welcomeIcon = document.getElementById("welcomeIcon");

  const now = new Date();
  const hour = now.getHours();

  let saludo = "Hola";
  let icono = "☀️";

  if (hour >= 6 && hour < 12) {
    saludo = "Buenos días";
    icono = "🌅";
  } else if (hour >= 12 && hour < 20) {
    saludo = "Buenas tardes";
    icono = "☀️";
  } else {
    saludo = "Buenas noches";
    icono = "🌙";
  }

  const fecha = now.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const hora = now.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });

  welcomeText.textContent = `${saludo}, ${currentUserNameValue}`;
  dateTime.textContent = `${fecha} — ${hora}`;
  welcomeIcon.textContent = icono;
}

setInterval(updateWelcomeBlock, 1000);
updateWelcomeBlock();



  // ======================================================
  //  NAVEGACIÓN ENTRE PANTALLAS
  // ======================================================

function navigateTo(screenId) {
  const target = document.getElementById(screenId);
  if (!target) return;
  const wasHidden = target.classList.contains("hidden");
  document.querySelectorAll(".screen").forEach(screen => screen.classList.add("hidden"));
  target.classList.remove("hidden");
  updateBottomNavActive(screenId);
  document.getElementById("bottomMenuPanel")?.classList.remove("show");
  if (wasHidden) window.scrollTo(0,0);
  if (screenId === "calendarScreen") {
    ensureEventCalendar();
    if (getEventsState().status === "error") startHouseholdEvents(window.currentHouseholdId,{retry:true});
    requestAnimationFrame(() => calendar?.updateSize());
  }
  if (screenId === "workCalendarScreen" && window.selectedWorkMember) {
    requestAnimationFrame(() => {
      if (!document.getElementById("workCalendar").classList.contains("hidden")) window.workCalendar?.updateSize();
    });
    if (wasHidden) window.loadWorkDaysForMember?.(window.selectedWorkMember);
  }
}
window.micasaNavigateTo = navigateTo;
document.querySelectorAll(".home-btn[data-screen]").forEach(btn => btn.addEventListener("click", () => navigateTo(btn.dataset.screen)));

// ======================================================
//  ACTUALIZAR BARRA INFERIOR ACTIVA
// ======================================================

function updateBottomNavActive(screenId) {
  // La barra nueva usa .home-btn para las pantallas principales.
  // Conservamos .nav-btn para compatibilidad con la navegación anterior.
  document.querySelectorAll(".bottom-nav [data-screen]").forEach(btn => {
    btn.classList.toggle("nav-active", btn.getAttribute("data-screen") === screenId);
  });
}

  document.querySelectorAll(".backHome").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
      screens.home.classList.remove("hidden");
    });
  });

  // ======================================================
  //  FORMULARIOS AUTH (CORREGIDO)
  // ======================================================

  showRegisterBtn.addEventListener("click", () => {
    loginBox.classList.add("hidden");
    registerForm.classList.remove("hidden");
    joinForm.classList.add("hidden");
  });

  showJoinBtn.addEventListener("click", () => {
    loginBox.classList.add("hidden");
    registerForm.classList.add("hidden");
    joinForm.classList.remove("hidden");
  });

  backFromRegister.addEventListener("click", () => {
    registerForm.classList.add("hidden");
    joinForm.classList.add("hidden");
    loginBox.classList.remove("hidden");
  });

  backFromJoin.addEventListener("click", () => {
    joinForm.classList.add("hidden");
    registerForm.classList.add("hidden");
    loginBox.classList.remove("hidden");
  });

  // ======================================================
  //  VISIBILIDAD
  // ======================================================
  function showLogin() {
    authScreen.classList.remove("hidden");
    loginBox.classList.remove("hidden");
    registerForm.classList.add("hidden");
    joinForm.classList.add("hidden");
    app.classList.add("hidden");
    appHeader.classList.add("hidden");
  }

 function showApp() {
  authScreen.classList.add("hidden");
  app.classList.remove("hidden");
  appHeader.classList.remove("hidden");

  document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
  screens.home.classList.remove("hidden");
}


  // ======================================================
  //  LOGIN
  // ======================================================
  loginBtn.addEventListener("click", async () => {
    try {
      await signInWithEmailAndPassword(auth, emailInput.value, passwordInput.value);
    } catch (err) {
      alert(err.message);
    }
  });

  logoutBtn.addEventListener("click", () => signOut(auth));

  // ======================================================
  //  REGISTRO
  // ======================================================
  registerBtn.addEventListener("click", async () => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, regEmailInput.value, regPasswordInput.value);
      const uid = cred.user.uid;

      await setDoc(doc(db, "users", uid), {
        name: nameInput.value,
        email: regEmailInput.value,
        createdAt: serverTimestamp()
      });

      await setDoc(doc(db, "households", uid), {
        name: "Mi Casa",
        owner: uid,
        members: { [uid]: true },
        createdAt: serverTimestamp()
      });

      alert("Usuario y hogar creados");
      showLogin();
    } catch (err) {
      alert(err.message);
    }
  });

  // ======================================================
  //  UNIRSE CON CÓDIGO
  // ======================================================
  joinHouseholdBtn.addEventListener("click", async () => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, joinEmailInput.value, joinPasswordInput.value);
      const uid = cred.user.uid;

      const code = inviteCodeInput.value.toUpperCase();
      const snap = await getDoc(doc(db, "invitations", code));

      if (!snap.exists()) {
        alert("Código inválido");
        return;
      }

      const householdId = snap.data().householdId;

      await setDoc(doc(db, "users", uid), {
        name: joinNameInput.value,
        email: joinEmailInput.value,
        createdAt: serverTimestamp()
      });

      await updateDoc(doc(db, "households", householdId), {
        [`members.${uid}`]: true
      });

      alert("Te has unido al hogar");
      showLogin();
    } catch (err) {
      alert(err.message);
    }
  });

  // ======================================================
  //  CAMBIO DE USUARIO
  // ======================================================
  let authLoadVersion = 0;
  onAuthStateChanged(auth, async (user) => {
    const version = ++authLoadVersion;
    if (!user) {
      window.currentHouseholdId = null;
      resetHouseholdEvents();
      if (unsubscribeTasks) { unsubscribeTasks(); unsubscribeTasks = null; }
      if (unsubscribeProducts) { unsubscribeProducts(); unsubscribeProducts = null; }
      currentListId = null;
      document.getElementById("productsView").classList.add("hidden");
      document.getElementById("listsView").classList.remove("hidden");
      document.getElementById("listsContainer").classList.remove("hidden");
      document.getElementById("listsContainer").replaceChildren();
      document.querySelector(".shopping-header").classList.remove("hidden");
      document.getElementById("shoppingScreenTitle").classList.remove("hidden");
      app.querySelectorAll(".modal").forEach(modal=>modal.classList.add("hidden"));
      window.dispatchEvent(new CustomEvent("micasa:household-cleared"));
      showLogin();
      return;
    }
    try {
      const [userDoc, householdSnap] = await Promise.all([
        getDoc(doc(db,"users",user.uid)),
        getDocs(query(collection(db,"households"),where(`members.${user.uid}`,"==",true)))
      ]);
      if (version !== authLoadVersion) return;
      const profile = userDoc.data() || {};
      currentUserNameValue = profile.name || profile.displayName || "";
      let householdData;
      if (householdSnap.empty) {
        householdData = { name:"Mi Casa", owner:user.uid, members:{[user.uid]:true}, createdAt:serverTimestamp() };
        await setDoc(doc(db,"households",user.uid),householdData);
        if (version !== authLoadVersion) return;
        window.currentHouseholdId = user.uid;
      } else {
        window.currentHouseholdId = householdSnap.docs[0].id;
        householdData = householdSnap.docs[0].data();
      }
      houseNameText.textContent = householdData.name || "Mi Casa";
      updateWelcomeBlock();
      window.dispatchEvent(new CustomEvent("micasa:session-profile", {detail:{uid:user.uid,profile}}));
      // El primer fotograma ya tiene la configuración y las tarjetas finales (o su estado de carga).
      startHouseholdEvents(window.currentHouseholdId);
      window.dispatchEvent(new CustomEvent("micasa:household-ready", { detail: {
        householdId:window.currentHouseholdId, members:householdData.members || {}, userId:user.uid, profile
      }}));
      showApp();
      updateBottomNavActive("homeScreen");
      loadShoppingLists();
      loadTasks();
    } catch (error) {
      if (version !== authLoadVersion) return;
      console.error("Error inicializando el hogar:",error);
      showLogin();
      alert("No se ha podido cargar el hogar. Comprueba la conexión e inicia sesión de nuevo.");
    }
  });

  // ======================================================
// MIEMBROS CORREGIDO
// ======================================================
async function loadMembers() {
  const familyList = document.getElementById("familyMembersList");
  if (!familyList) return; // family-dashboard.js gestiona los perfiles.
  const snap = await getDoc(doc(db, "households", currentHouseholdId));
  const membersData = snap.data().members || {};
  familyList.innerHTML = "";

  // Selector del calendario laboral
  const workSelect = document.getElementById("workMemberSelect");
  const currentSelection = workSelect ? workSelect.value : "";

  if (workSelect) {
    workSelect.innerHTML = `<option value="">Seleccionar miembro</option>`;
  }

  // Recorrer miembros
  for (const uid in membersData) {
    const u = await getDoc(doc(db, "users", uid));
    if (!u.exists()) continue;
    const data = u.data() || {};

    const name = data.name || data.displayName || "Sin nombre";
    const avatar = data.avatar || "padre1";

    // --- Añadir a la lista de miembros (menú lateral) ---
    const item = document.createElement("div");
    item.classList.add("family-member");

    item.innerHTML = `
      <div class="family-avatar">${AVATARS[avatar]}</div>
      <span>${name}</span>
    `;

    familyList.appendChild(item);
    item.addEventListener("click", () => openProfile(uid));

    // --- Añadir al selector del calendario laboral ---
    if (workSelect) {
      const option = document.createElement("option");
      option.value = uid;
      option.textContent = name;
      workSelect.appendChild(option);
    }
  }

  // Restaurar la selección previa si sigue existiendo
  if (workSelect && currentSelection) {
    const exists = Array.from(workSelect.options).some(opt => opt.value === currentSelection);
    if (exists) {
      workSelect.value = currentSelection;
      window.selectedWorkMember = currentSelection;
      // Opcional: recargar los días del calendario para el miembro seleccionado
      await loadWorkDaysForMember(window.selectedWorkMember);
    } else {
      workSelect.dispatchEvent(new Event("change", { bubbles:true }));
    }
  }
}

// ======================================================
// ======================================================
// ======================================================
//  MENÚ DESPLEGABLE DE LA BARRA
// ======================================================

const menuNav = document.getElementById("menuNav");
const bottomMenuPanel = document.getElementById("bottomMenuPanel");

if (menuNav && bottomMenuPanel) {

  // 🔥 Abrir / cerrar menú
  menuNav.addEventListener("click", (e) => {
    e.stopPropagation();
    bottomMenuPanel.classList.toggle("show");
  });

  // 🔥 Navegar desde el menú
  bottomMenuPanel.addEventListener("click", event => {
    const btn = event.target.closest(".menu-item");
    if (btn) navigateTo(btn.dataset.screen);
  });

  document.addEventListener("click", (e) => {
  if (!e.target.closest("#bottomMenuPanel") && 
      !e.target.closest("#menuNav")) {
    bottomMenuPanel?.classList.remove("show");
  }
});

}

// ======================================================
//  INVITAR MIEMBROS (CORREGIDO)
// ======================================================

inviteBtnInside?.addEventListener("click", async () => {

  if (!currentHouseholdId || !auth.currentUser) {
    alert("No se ha cargado el hogar actual.");
    return;
  }

  // Generar código
  const code = Math.random().toString(36).substring(2, 10).toUpperCase();

  // Guardarlo en Firestore
  await setDoc(doc(db, "invitations", code), {
    householdId: currentHouseholdId,
    createdBy: auth.currentUser.uid,
    createdAt: serverTimestamp()
  });

  // Mostrar modal
  inviteCodeBox.textContent = code;
  inviteModal.classList.remove("hidden");
});

// Cerrar modal
closeInviteModal.addEventListener("click", () => {
  inviteModal.classList.add("hidden");
});

// ======================================================
// NUEVO EVENTO (el calendario usa la misma colección events de siempre)
// ======================================================
const addEventModal = document.getElementById("addEventModal");
const saveEventBtn = document.getElementById("saveEventBtn");
const closeEventModal = document.getElementById("closeEventModal");
const notifyList = document.getElementById("notifyList");
const eventSaveStatus = document.getElementById("eventSaveStatus");
const eventColors = { padres:"#ff6b6b", hijos:"#4dabf7", casa:"#51cf66" };
let notifyLoadVersion = 0;
let emailClientPromise = null;

// En Safari el teclado puede reducir y desplazar solo el viewport visual.
function syncVisualViewport() {
  const viewport=window.visualViewport;
  if (!viewport) return;
  document.documentElement.style.setProperty("--micasa-visual-height",viewport.height+"px");
  document.documentElement.style.setProperty("--micasa-visual-top",viewport.offsetTop+"px");
}
syncVisualViewport();
window.visualViewport?.addEventListener("resize",syncVisualViewport,{passive:true});
window.visualViewport?.addEventListener("scroll",syncVisualViewport,{passive:true});

function setEventSaveStatus(message) {
  eventSaveStatus.textContent = message;
  eventSaveStatus.classList.toggle("hidden", !message);
}

function loadEmailClient() {
  if (emailClientPromise) return emailClientPromise;
  emailClientPromise = new Promise((resolve,reject) => {
    const initialize = () => {
      try { window.emailjs.init("0sPny-acy_XcDU9mn"); resolve(window.emailjs); }
      catch (error) { reject(error); }
    };
    if (window.emailjs) return initialize();
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js";
    script.async = true;
    const timeout = setTimeout(() => { script.remove(); reject(new Error("Tiempo de espera del servicio de correo")); }, 12000);
    script.onload = () => { clearTimeout(timeout); initialize(); };
    script.onerror = () => { clearTimeout(timeout); script.remove(); reject(new Error("No se pudo cargar EmailJS")); };
    document.head.appendChild(script);
  }).catch(error => { emailClientPromise = null; throw error; });
  return emailClientPromise;
}

function openAddEventModal(dateValue = "", preset = {}) {
  const household = window.currentHouseholdId;
  if (!household || !auth.currentUser) return;
  document.getElementById("eventDate").value = dateValue || localDateKey(new Date());
  document.getElementById("eventTime").value = preset.time || "";
  document.getElementById("eventShortTitle").value = preset.title || "";
  document.getElementById("eventDescription").value = preset.description || "";
  document.getElementById("eventCategory").value = "padres";
  setEventSaveStatus("");
  addEventModal.classList.remove("hidden");
  addEventModal.querySelector(".event-editor-body").scrollTop = 0;
  loadNotifyList(household);
}
window.micasaOpenAddEvent = openAddEventModal;

function closeNewEvent() {
  if (saveEventBtn.disabled) return;
  ++notifyLoadVersion;
  addEventModal.classList.add("hidden");
}
closeEventModal.addEventListener("click",closeNewEvent);

async function loadNotifyList(household) {
  const version = ++notifyLoadVersion;
  const uid = auth.currentUser?.uid;
  const active = () => version === notifyLoadVersion && household === window.currentHouseholdId && uid === auth.currentUser?.uid;
  notifyList.innerHTML = '<p class="notify-empty">Cargando miembros…</p>';
  try {
    let members = window.micasaGetFamilyMembers?.(household);
    if (!Array.isArray(members)) {
      const snap = await getDoc(doc(db,"households",household));
      members = (await Promise.all(Object.keys(snap.data()?.members || {}).filter(id=>id!==uid).map(async memberId => {
        try {
          const user = await getDoc(doc(db,"users",memberId));
          return user.exists() ? { ...user.data(), uid:memberId } : null;
        } catch { return null; }
      }))).filter(Boolean);
    }
    if (!active()) return;
    members = members.filter(member => member.uid !== uid);
    if (!members.length) {
      notifyList.innerHTML = '<p class="notify-empty">No hay otros miembros en el hogar.</p>';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const member of members) {
      const name = member.name || member.displayName || "Miembro";
      const label = document.createElement("label");
      label.className = "notify-member";
      const avatar = document.createElement("span");
      avatar.className = "notify-avatar";
      avatar.textContent = name.trim().charAt(0).toUpperCase() || "?";
      avatar.setAttribute("aria-hidden","true");
      const copy = document.createElement("span");
      copy.className = "notify-member-copy";
      const strong = document.createElement("strong");
      strong.textContent = name;
      const email = document.createElement("small");
      email.textContent = member.email || "Sin correo electrónico";
      copy.append(strong,email);
      const check = document.createElement("input");
      check.type = "checkbox"; check.className = "notify-check";
      check.dataset.email = member.email || ""; check.dataset.name = name;
      check.disabled = !member.email;
      label.append(avatar,copy,check);
      fragment.append(label);
    }
    notifyList.replaceChildren(fragment);
  } catch (error) {
    if (!active()) return;
    console.error("Error cargando destinatarios:",error);
    notifyList.innerHTML = '<p class="notify-empty">No se han podido cargar los miembros. Puedes guardar sin avisos o cerrar y reintentar.</p>';
  }
}

document.getElementById("addEventForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (saveEventBtn.disabled || !window.currentHouseholdId) return;
  const household = window.currentHouseholdId;
  const date = document.getElementById("eventDate").value;
  const time = document.getElementById("eventTime").value;
  const description = document.getElementById("eventDescription").value.trim();
  const category = document.getElementById("eventCategory").value;
  const shortTitle = document.getElementById("eventShortTitle").value.trim();
  if (!date || !time || !description) return setEventSaveStatus("Completa la fecha, la hora y la descripción.");
  const recipients = [...notifyList.querySelectorAll(".notify-check:checked:not(:disabled)")].map(check => ({email:check.dataset.email,name:check.dataset.name}));
  saveEventBtn.disabled = closeEventModal.disabled = true;
  saveEventBtn.textContent = "Guardando…";
  setEventSaveStatus("Guardando evento…");
  try {
    await addDoc(collection(db,"households",household,"events"),{ date,time,description,shortTitle,category,color:eventColors[category] || "#1764e8",createdAt:serverTimestamp() });
  } catch (error) {
    console.error("Error guardando evento:",error);
    setEventSaveStatus("No se ha guardado el evento. Comprueba la conexión y vuelve a intentarlo.");
    saveEventBtn.disabled = closeEventModal.disabled = false;
    saveEventBtn.textContent = "Guardar evento";
    return;
  }
  // El evento se guarda una sola vez. Un fallo de correo no elimina ni duplica el evento.
  let notificationFailed = false;
  if (recipients.length) {
    setEventSaveStatus("Evento guardado. Enviando avisos…");
    saveEventBtn.textContent = "Enviando…";
    try {
      const client = await loadEmailClient();
      const results = await Promise.allSettled(recipients.map(recipient => client.send("service_2yful4g","template_rg45ekn",{
        to_email:recipient.email, to_name:recipient.name, from_name:currentUserNameValue,
        event_title:shortTitle || description, event_date:date, event_time:time, description
      })));
      notificationFailed = results.some(result=>result.status==="rejected");
    } catch (error) {
      console.error("Error enviando avisos:",error);
      notificationFailed = true;
    }
  }
  saveEventBtn.disabled = closeEventModal.disabled = false;
  saveEventBtn.textContent = "Guardar evento";
  closeNewEvent();
  if (notificationFailed) alert("El evento se ha guardado, pero no se han podido enviar todos los avisos por correo.");
});

// ======================================================
// EDICIÓN, DETALLES Y CALENDARIO DE EVENTOS
// ======================================================
function findEvent(id) { return getEventsState().events.find(event=>event.id===id); }

function openEditEvent(event) {
  if (!event) return;
  const modal = document.getElementById("editEventModal");
  modal.dataset.eventId = event.id;
  document.getElementById("editDate").value = event.date || "";
  document.getElementById("editTime").value = (event.time || "").slice(0,5);
  document.getElementById("editShortTitle").value = event.shortTitle || "";
  document.getElementById("editCategory").value = event.category || "casa";
  document.getElementById("editDescription").value = event.description || "";
  modal.classList.remove("hidden");
  modal.querySelector(".modal-content").scrollTop = 0;
}

document.getElementById("saveEditEventBtn").addEventListener("click", async () => {
  const modal = document.getElementById("editEventModal");
  const button = document.getElementById("saveEditEventBtn");
  const id = modal.dataset.eventId;
  const shortTitle = document.getElementById("editShortTitle").value.trim();
  const date = document.getElementById("editDate").value;
  const time = document.getElementById("editTime").value;
  const category = document.getElementById("editCategory").value;
  const description = document.getElementById("editDescription").value.trim();
  if (!id || !window.currentHouseholdId || !date || !time || !description) return alert("Completa la fecha, la hora y la descripción.");
  button.disabled = true;
  try {
    await updateDoc(doc(db,"households",window.currentHouseholdId,"events",id),{shortTitle,date,time,category,description,color:eventColors[category] || "#1764e8"});
    modal.classList.add("hidden");
  } catch (error) { console.error("Error editando evento:",error); alert("No se han guardado los cambios."); }
  finally { button.disabled = false; }
});
document.getElementById("closeEditEventModal").addEventListener("click", () => document.getElementById("editEventModal").classList.add("hidden"));

let calendar = null;

// FullCalendar se construye al abrir la pantalla, no durante el arranque.
function ensureEventCalendar() {
  if (calendar || !window.currentHouseholdId || !window.FullCalendar) return;
  const calendarEl = document.getElementById("calendar");
  calendar = new FullCalendar.Calendar(calendarEl, {
    initialView:"dayGridMonth", locale:spanishCalendar,
    headerToolbar:{left:"title",center:"",right:"prev,next today"},
    titleFormat:{month:"long",year:"numeric"}, dayHeaderFormat:{weekday:"short"},
    height:"auto",firstDay:1,showNonCurrentDates:false,fixedWeekCount:false,eventDisplay:"block",
    editable:true,eventDurationEditable:false,
    views:{dayGridMonth:{dayMaxEvents:2,displayEventTime:false},listMonth:{editable:false}},
    events(info, success) {
      const start = localDateKey(info.start), end = localDateKey(info.end);
      const state = getEventsState();
      if (state.householdId !== window.currentHouseholdId) return success([]);
      const events = state.events.filter(event => event.date >= start && event.date < end).map(event => {
        const time = /^\d{2}:\d{2}/.test(event.time || "") ? event.time : "";
        return {
          id:event.id, title:event.shortTitle || event.description || "Evento",
          start:time ? `${event.date}T${time}` : event.date, allDay:!time,
          backgroundColor:event.color,borderColor:event.color,
          extendedProps:{description:event.description,category:event.category,color:event.color,time}
        };
      });
      success(events);
    },
    dateClick(info) { openAddEventModal(info.dateStr.slice(0,10)); },
    eventClick(info) { openEditEvent(findEvent(info.event.id)); },
    eventDidMount(info) {
      const color=info.event.extendedProps.color;
      info.el.style.setProperty("--event-color",/^#[0-9a-f]{6}$/i.test(color)?color:"#1764e8");
      info.el.title=info.event.title + (info.event.extendedProps.time ? " · " + info.event.extendedProps.time : "");
    },
    datesSet(info) { document.querySelectorAll("[data-event-view]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.eventView===info.view.type))); },
    eventDrop:handleEventDrop
  });
  window.eventCalendar = calendar;
  calendar.render();
}
subscribeHouseholdEvents(state => {
  const status=document.getElementById("eventCalendarStatus");
  status.textContent=state.status==="loading"?"Cargando eventos…":state.status==="error"?"No se han podido cargar los eventos. Vuelve a abrir el calendario para reintentar.":"";
  status.classList.toggle("hidden",!status.textContent);
  calendar?.refetchEvents();
});
document.querySelectorAll("[data-event-view]").forEach(button => button.addEventListener("click",()=>{
  ensureEventCalendar();
  if (calendar) { calendar.changeView(button.dataset.eventView); calendar.updateSize(); }
}));
document.getElementById("calendarAddEventBtn").addEventListener("click",()=>{
  const viewDate=calendar?.getDate() || new Date(),today=new Date();
  const sameMonth=today.getFullYear()===viewDate.getFullYear()&&today.getMonth()===viewDate.getMonth();
  openAddEventModal(localDateKey(sameMonth?today:viewDate));
});

function openEventDetails(event) {
  if (!event) return;
  const modal=document.getElementById("eventDetailsModal");
  document.getElementById("detailDate").textContent=event.date;
  document.getElementById("detailTime").textContent=event.time || "Sin hora";
  document.getElementById("detailDescription").textContent=event.description || event.shortTitle || "";
  document.getElementById("detailCategory").textContent=({padres:"Padre/Madre",hijos:"Hij@s",casa:"Casa"})[event.category] || event.category || "";
  modal.dataset.eventId=event.id;
  modal.classList.remove("hidden");
}
window.addEventListener("micasa:open-event",event=>openEventDetails(findEvent(event.detail?.id)));
document.getElementById("closeEventDetails").addEventListener("click",()=>document.getElementById("eventDetailsModal").classList.add("hidden"));
document.getElementById("editEventDetailsBtn").addEventListener("click",()=>{
  const modal=document.getElementById("eventDetailsModal");
  const event=findEvent(modal.dataset.eventId);
  modal.classList.add("hidden");
  openEditEvent(event);
});

async function deleteEventFromModal(modalId,buttonId) {
  const modal=document.getElementById(modalId),button=document.getElementById(buttonId);
  const id=modal.dataset.eventId;
  if (!id || !window.currentHouseholdId || !confirm("¿Eliminar este evento del calendario familiar?")) return;
  button.disabled=true;
  try {
    await deleteDoc(doc(db,"households",window.currentHouseholdId,"events",id));
    modal.classList.add("hidden");
  } catch(error) { console.error("Error eliminando evento:",error); alert("No se ha podido eliminar el evento."); }
  finally {button.disabled=false;}
}
document.getElementById("deleteEventBtn").addEventListener("click",()=>deleteEventFromModal("eventDetailsModal","deleteEventBtn"));
document.getElementById("deleteEditEventBtn").addEventListener("click",()=>deleteEventFromModal("editEventModal","deleteEditEventBtn"));
async function handleEventDrop(info) {
  const event=info.event;
  try {
    await updateDoc(doc(db,"households",window.currentHouseholdId,"events",event.id),{date:localDateKey(event.start),time:event.extendedProps.time || ""});
  } catch(error) {
    info.revert(); console.error("Error moviendo evento:",error); alert("No se ha podido mover el evento.");
  }
}

async function openProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  const data = snap.data();

  const modal = document.getElementById("profileModal");
  modal.dataset.uid = uid;

  // Rellenar datos
  document.getElementById("profileName").value = data.name || "";
  document.getElementById("profileRole").value = data.role || "invitado";
  document.getElementById("profileBirthday").value = data.birthday || "";
  document.getElementById("profileNotes").value = data.familyNotes || "";
  const avatar = data.avatar || "padre1";
document.getElementById("profileAvatar").value = avatar;
document.getElementById("profileAvatarPreview").innerHTML = AVATARS[avatar];


// Vista previa del avatar al cambiar el selector
document.getElementById("profileAvatar").addEventListener("change", (e) => {
  document.getElementById("profileAvatarPreview").innerHTML =
    AVATARS[e.target.value];
});

const deleteBtn = document.getElementById("deleteMemberBtn");

const householdSnap = await getDoc(doc(db, "households", currentHouseholdId));
const isOwner = householdSnap.data().owner === auth.currentUser.uid;

if (isOwner && uid !== auth.currentUser.uid) {
  deleteBtn.classList.remove("hidden");
} else {
  deleteBtn.classList.add("hidden");
}



  const saveBtn = document.getElementById("saveProfileBtn");

  // 🔒 Solo puede editar su propio perfil
  if (uid !== auth.currentUser.uid) {
    document.getElementById("profileName").disabled = true;
    document.getElementById("profileRole").disabled = true;
    document.getElementById("profileAvatar").disabled = true;
    document.getElementById("profileBirthday").disabled = true;
    document.getElementById("profileNotes").disabled = true;
    saveBtn.classList.add("hidden");
  } else {
    document.getElementById("profileName").disabled = false;
    document.getElementById("profileRole").disabled = false;
    document.getElementById("profileAvatar").disabled = false;
    document.getElementById("profileBirthday").disabled = false;
    document.getElementById("profileNotes").disabled = false;
    saveBtn.classList.remove("hidden");
  }

  modal.classList.remove("hidden");
}

window.openFamilyProfile = openProfile;


document.getElementById("closeProfileModal").addEventListener("click", () => {
  document.getElementById("profileModal").classList.add("hidden");
});

document.getElementById("saveProfileBtn").addEventListener("click", async () => {
  const modal = document.getElementById("profileModal");
  const uid = modal.dataset.uid;

  if (uid !== auth.currentUser.uid) return;

  const name = document.getElementById("profileName").value;
  const role = document.getElementById("profileRole").value;
  const avatar = document.getElementById("profileAvatar").value;
  const birthday = document.getElementById("profileBirthday").value;
  const familyNotes = document.getElementById("profileNotes").value.trim();

  await updateDoc(doc(db, "users", uid), {
    name,
    role,
    avatar,
    birthday,
    familyNotes
  });

  modal.classList.add("hidden");
  loadMembers();
  window.dispatchEvent(new CustomEvent("micasa:profiles-updated"));
});

document.getElementById("deleteMemberBtn").addEventListener("click", async () => {
  const modal = document.getElementById("profileModal");
  const uid = modal.dataset.uid;

  if (!confirm("¿Seguro que quieres eliminar a este miembro del hogar?")) return;

  await updateDoc(doc(db, "households", currentHouseholdId), {
    [`members.${uid}`]: deleteField()
  });

  modal.classList.add("hidden");
  loadMembers();
  window.dispatchEvent(new CustomEvent("micasa:profiles-updated"));
});

  // ======================================================
// ======================================================
//  COMPRAS (MULTILISTAS)
// ======================================================

const addProductBtn = document.getElementById("addProductBtn");
const createListBtn = document.getElementById("createListBtn");
const toggleListsBtn = document.getElementById("toggleListsBtn");
const listsContainer = document.getElementById("listsContainer");

const deleteListModal = document.getElementById("deleteListModal");
const confirmDeleteListBtn = document.getElementById("confirmDeleteListBtn");
const cancelDeleteListBtn = document.getElementById("cancelDeleteListBtn");

let currentListId = null;
window.micasaGetCurrentListId = () => currentListId;
let listIdToDelete = null;

/* =====================================================
   CREAR LISTAS DESDE CATÁLOGO DE SUPERMERCADOS
===================================================== */
const SHOPPING_LIST_TEMPLATES = {
  mercadona: { name: "Mercadona", color: "#168447", icon: "M", logo: "assets/store-logos/mercadona.svg" },
  carrefour: { name: "Carrefour", color: "#0756a5", icon: "✦", logo: "assets/store-logos/carrefour.svg" },
  lidl: { name: "Lidl", color: "#0050aa", icon: "L", logo: "assets/store-logos/lidl.svg" },
  dia: { name: "DIA", color: "#d71920", icon: "D", logo: "assets/store-logos/dia.svg" },
  alcampo: { name: "Alcampo", color: "#e32636", icon: "A", logo: "assets/store-logos/alcampo.svg" }
};

createListBtn?.addEventListener("click", () => {
  document.getElementById("customListFields")?.classList.add("hidden");
  document.getElementById("shoppingTemplates")?.classList.remove("hidden");
  document.getElementById("createListTitle").textContent = "Nueva lista";
  createListModal?.classList.remove("hidden");
  createListModal?.querySelector(".create-list-body").scrollTo(0,0);
});

const saveNewListBtn = document.getElementById("saveNewListBtn");
const newListNameInput = document.getElementById("newListName");
const createListModal = document.getElementById("createListModal");
const closeListModalBtn = document.getElementById("closeListModalBtn");

async function createShoppingListRecord({ name, color, icon = "🛒", templateId = null }) {
  if (!name || !currentHouseholdId) return;
  // Una lista por supermercado: si ya existe, se evita crear duplicados.
  if (templateId) {
    const existing = await getDocs(query(
      collection(db, "shoppingLists"),
      where("householdId", "==", currentHouseholdId),
      where("templateId", "==", templateId)
    ));
    if (!existing.empty) {
      const archived = existing.docs.some(item => item.data().archived === true);
      alert(archived ? `Tienes una lista de ${name} en Listas guardadas. Puedes reutilizarla desde allí.` : `Ya tienes una lista de ${name}. Puedes abrirla desde tus listas.`);
      return;
    }
  }
  await addDoc(collection(db, "shoppingLists"), {
    name,
    householdId: currentHouseholdId,
    color,
    icon,
    templateId,
    createdAt: serverTimestamp()
  });
  createListModal?.classList.add("hidden");
  loadShoppingLists();
  window.dispatchEvent(new CustomEvent("micasa:shopping-lists-updated"));
}

// Elegir una plantilla añade esa lista a las listas del hogar; el catálogo no crea listas por sí solo.
document.getElementById("shoppingTemplates")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-template]");
  if (!button) return;
  const templateId = button.dataset.template;
  if (templateId === "custom") {
    document.getElementById("shoppingTemplates")?.classList.add("hidden");
    document.getElementById("customListFields")?.classList.remove("hidden");
    document.getElementById("createListTitle").textContent = "Personalizar lista";
    return;
  }
  const template = SHOPPING_LIST_TEMPLATES[templateId];
  if (!template) return;
  button.disabled = true;
  try {
    await createShoppingListRecord({ ...template, templateId });
  } catch (error) {
    console.error("Error creando lista predeterminada:", error);
    alert("No se ha podido crear la lista. Inténtalo de nuevo.");
  } finally {
    button.disabled = false;
  }
});

saveNewListBtn?.addEventListener("click", async () => {
  const name = newListNameInput?.value.trim();
  if (!name || !currentHouseholdId) return;
  const color = document.getElementById("newListColor")?.value || "#4CAF50";
  try {
    await createShoppingListRecord({ name, color, icon: "🛒" });
    newListNameInput.value = "";
  } catch (error) {
    console.error("Error creando lista personalizada:", error);
    alert("No se ha podido crear la lista. Inténtalo de nuevo.");
  }
});

document.getElementById("backToTemplatesBtn")?.addEventListener("click", () => {
  document.getElementById("customListFields")?.classList.add("hidden");
  document.getElementById("shoppingTemplates")?.classList.remove("hidden");
  document.getElementById("createListTitle").textContent = "Nueva lista";
});

closeListModalBtn?.addEventListener("click", () => {
  createListModal?.classList.add("hidden");
});

/* =====================================================
   CARGAR LISTAS Y CONTADOR DE PRODUCTOS
===================================================== */
let shoppingListsLoadVersion = 0;

async function loadShoppingLists() {
  if (!listsContainer || !window.currentHouseholdId) return;
  const version = ++shoppingListsLoadVersion;
  const household = window.currentHouseholdId;
  const active = () => version===shoppingListsLoadVersion && household===window.currentHouseholdId;
  try {
    const snap = await getDocs(query(collection(db,"shoppingLists"),where("householdId","==",household)));
    const records = await Promise.all(snap.docs.filter(record=>record.data().archived!==true).map(async record=>{
      const data = record.data();
      const products = await getDocs(collection(db,"shoppingLists",record.id,"products"));
      return {id:record.id,data,count:products.docs.filter(product=>!product.data().completed).length};
    }));
    if (!active()) return;
    const fragment = document.createDocumentFragment();
    let pending = 0;
    for (const {id,data,count} of records) {
      pending += count;
      const div = document.createElement("div");
      div.className = "shopping-list-card";
      div.dataset.id=id; div.dataset.name=data.name || "Lista"; div.dataset.template=data.templateId || "";
      const template = SHOPPING_LIST_TEMPLATES[data.templateId];
      const icon = data.icon || template?.icon || "🛒";
      const logo = template?.logo;
      const color = /^#[0-9a-f]{6}$/i.test(data.color || "") ? data.color : "#4CAF50";
      div.dataset.color=color;
      div.innerHTML = `<div class="list-row" style="--list-color:${color}">
        ${logo ? `<img class="shopping-list-store-icon" src="${logo}" alt="" aria-hidden="true" loading="lazy">` : `<span class="shopping-list-store-icon" aria-hidden="true">${escapeShoppingText(icon)}</span>`}
        <h3 class="list-name">${escapeShoppingText(data.name || "Lista")}</h3>
        <span class="shopping-list-count ${count===0?"is-empty":""}">${count} ${count===1?"producto":"productos"}</span>
        <div class="list-actions"><button class="archiveListBtn subtle-save-list" data-id="${escapeShoppingText(id)}" aria-label="Guardar lista para reutilizar" title="Guardar lista"><span aria-hidden="true">⌑</span></button><button class="deleteListBtn" data-id="${escapeShoppingText(id)}" aria-label="Eliminar lista">🗑</button></div>
      </div>`;
      fragment.append(div);
    }
    listsContainer.replaceChildren(fragment);
    const summary=document.getElementById("dashboardShoppingSummary");
    summary.innerHTML=`<strong>${pending}</strong><span>${pending===1?"producto pendiente":"productos pendientes"}</span>`;
    if (!shoppingArchiveModal.classList.contains("hidden")) loadShoppingArchive().catch(console.warn);
  } catch (error) {
    if (!active()) return;
    console.error("Error cargando listas:",error);
    document.getElementById("dashboardShoppingSummary").innerHTML='<strong>—</strong><span>sin datos disponibles</span>';
    if (!listsContainer.children.length) listsContainer.innerHTML='<p class="hub-empty">No se han podido cargar las listas.</p>';
  }
}

// Mantener actualizado el contador cuando se añade o elimina un producto.
window.addEventListener("micasa:shopping-updated", () => { loadShoppingLists(); });

/* =====================================================
   ARCHIVO DE LISTAS GUARDADAS / REUTILIZABLES
===================================================== */
const shoppingArchiveList = document.getElementById("shoppingArchiveList");
const shoppingArchiveModal = document.getElementById("shoppingArchiveModal");
const openShoppingArchiveBtn = document.getElementById("openShoppingArchiveBtn");
let editingShoppingArchiveId = null;
let archiveLoadVersion = 0;

function showShoppingArchive() {
  shoppingArchiveModal.classList.remove("hidden");
  shoppingArchiveList.innerHTML = '<p class="shopping-archive-empty">Cargando listas…</p>';
  loadShoppingArchive().catch(error => {
    console.warn("No se pudo cargar el archivo:",error);
    shoppingArchiveList.innerHTML = '<p class="shopping-archive-empty">No se han podido cargar las listas. Cierra y vuelve a abrir para reintentar.</p>';
  });
}
function closeShoppingArchive() {
  ++archiveLoadVersion;
  shoppingArchiveModal.classList.add("hidden");
  openShoppingArchiveBtn.focus();
}
openShoppingArchiveBtn.addEventListener("click", showShoppingArchive);
document.getElementById("closeShoppingArchiveBtn").addEventListener("click", closeShoppingArchive);
shoppingArchiveModal.addEventListener("click", event => { if (event.target === shoppingArchiveModal) closeShoppingArchive(); });
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !shoppingArchiveModal.classList.contains("hidden")) closeShoppingArchive();
});

async function loadShoppingArchive() {
  if (!shoppingArchiveList || !window.currentHouseholdId) return;
  const household = window.currentHouseholdId;
  const version = ++archiveLoadVersion;
  const snap = await getDocs(query(collection(db, "shoppingLists"), where("householdId", "==", household)));
  if (version !== archiveLoadVersion || household !== window.currentHouseholdId) return;
  const archivedDocs = snap.docs.filter(item => item.data().archived === true);
  if (!archivedDocs.length) {
    shoppingArchiveList.innerHTML = '<p class="shopping-archive-empty">Todavía no tienes listas guardadas.</p>';
    return;
  }
  const cards = await Promise.all(archivedDocs.map(async item => {
    const data = item.data();
    const safe = escapeShoppingText(data.name || "Lista guardada");
    const products = await getDocs(collection(db, "shoppingLists", item.id, "products"));
    const count = products.size;
    return `<article class="shopping-archive-card" data-archive-id="${item.id}">
      <div class="shopping-archive-card-main"><span class="shopping-archive-icon">${escapeShoppingText(data.icon || "🛒")}</span><div><strong>${safe}</strong><small>${count} ${count === 1 ? "producto" : "productos"}</small></div></div>
      <div class="shopping-archive-actions"><button type="button" class="reuseShoppingArchive" data-id="${item.id}">Reutilizar</button><button type="button" class="editShoppingArchive" data-id="${item.id}" aria-label="Editar lista">✎</button><button type="button" class="deleteShoppingArchive" data-id="${item.id}" aria-label="Borrar lista">🗑</button></div>
    </article>`;
  }));
  if (version === archiveLoadVersion && household === window.currentHouseholdId) shoppingArchiveList.innerHTML = cards.join("");
}

async function saveListToArchive(listId) {
  const listSnap = await getDoc(doc(db, "shoppingLists", listId));
  if (!listSnap.exists()) throw new Error("La lista ya no existe.");
  await updateDoc(doc(db, "shoppingLists", listId), { archived: true, archivedAt: serverTimestamp() });
  window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
  window.dispatchEvent(new CustomEvent("micasa:shopping-lists-updated"));
  alert("Lista guardada. Ya puedes reutilizarla cuando quieras.");
}

shoppingArchiveList?.addEventListener("click", async event => {
  const reuse = event.target.closest(".reuseShoppingArchive");
  const edit = event.target.closest(".editShoppingArchive");
  const remove = event.target.closest(".deleteShoppingArchive");
  try {
    if (reuse) {
      const archivedRef = doc(db, "shoppingLists", reuse.dataset.id);
      const productsSnap = await getDocs(collection(db, "shoppingLists", reuse.dataset.id, "products"));
      await updateDoc(archivedRef, { archived: false, reusedAt: serverTimestamp() });
      for (const productDoc of productsSnap.docs) {
        await updateDoc(doc(db, "shoppingLists", reuse.dataset.id, "products", productDoc.id), { completed: false });
      }
      closeShoppingArchive();
      window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
      window.dispatchEvent(new CustomEvent("micasa:shopping-lists-updated"));
      alert("La lista guardada vuelve a tus listas activas, con todos sus productos pendientes.");
    } else if (edit) {
      const snap = await getDoc(doc(db, "shoppingLists", edit.dataset.id));
      if (!snap.exists()) return;
      const data = snap.data();
      editingShoppingArchiveId = edit.dataset.id;
      document.getElementById("archiveEditName").value = data.name || "";
      const productsSnap = await getDocs(collection(db, "shoppingLists", edit.dataset.id, "products"));
      document.getElementById("archiveEditProducts").value = productsSnap.docs.map(productDoc => { const p = productDoc.data(); return `${p.name || ""} | ${p.qty ?? "1"} | ${p.price ?? 0}`; }).join("\n");
      shoppingArchiveModal.classList.add("hidden");
      document.getElementById("editShoppingArchiveModal").classList.remove("hidden");
    } else if (remove) {
      if (!confirm("¿Quieres borrar definitivamente esta lista guardada?")) return;
      const productsSnap = await getDocs(collection(db, "shoppingLists", remove.dataset.id, "products"));
      for (const productDoc of productsSnap.docs) await deleteDoc(doc(db, "shoppingLists", remove.dataset.id, "products", productDoc.id));
      await deleteDoc(doc(db, "shoppingLists", remove.dataset.id));
      await loadShoppingArchive();
    }
  } catch (error) {
    console.error("Error gestionando lista guardada:", error);
    alert("No se ha podido completar la operación. Comprueba la conexión.");
  }
});

document.getElementById("saveShoppingArchiveEdit")?.addEventListener("click", async () => {
  if (!editingShoppingArchiveId) return;
  const name = document.getElementById("archiveEditName").value.trim();
  if (!name) return alert("Escribe un nombre para la lista.");
  const products = document.getElementById("archiveEditProducts").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [productName, qty = "1", price = "0"] = line.split("|").map(part => part.trim());
    return { name: productName, qty, price: Number(String(price).replace(",", ".")) || 0 };
  }).filter(product => product.name);
  try {
    const archivedListRef = doc(db, "shoppingLists", editingShoppingArchiveId);
    await updateDoc(archivedListRef, { name, updatedAt: serverTimestamp() });
    const oldProducts = await getDocs(collection(db, "shoppingLists", editingShoppingArchiveId, "products"));
    for (const oldProduct of oldProducts.docs) await deleteDoc(doc(db, "shoppingLists", editingShoppingArchiveId, "products", oldProduct.id));
    for (const product of products) await addDoc(collection(db, "shoppingLists", editingShoppingArchiveId, "products"), { ...product, completed: false, createdAt: serverTimestamp() });
    document.getElementById("editShoppingArchiveModal").classList.add("hidden");
    editingShoppingArchiveId = null;
    showShoppingArchive();
  } catch (error) {
    console.error("Error guardando cambios de lista archivada:", error);
    alert("No se han podido guardar los cambios.");
  }
});
document.getElementById("cancelShoppingArchiveEdit")?.addEventListener("click", () => {
  document.getElementById("editShoppingArchiveModal").classList.add("hidden");
  editingShoppingArchiveId = null;
  showShoppingArchive();
});

/* =====================================================
   ABRIR LISTA
===================================================== */

function openList(listId, card) {
  currentListId = listId;
  const template = SHOPPING_LIST_TEMPLATES[card?.dataset.template];
  const mark = document.getElementById("ticketStoreMark");
  mark.replaceChildren();
  if (template?.logo) {
    const image=document.createElement("img"); image.src=template.logo; image.alt=""; mark.append(image);
  } else mark.textContent="🛒";
  document.getElementById("currentListTitle").textContent=card?.dataset.name || "Lista de la compra";
  document.querySelector(".shopping-ticket").style.setProperty("--ticket-accent",card?.dataset.color || "#1764e8");
  document.getElementById("shoppingScreenTitle").classList.add("hidden");
  document.querySelector(".shopping-header").classList.add("hidden");
  document.getElementById("listsView").classList.add("hidden");
  document.getElementById("productsView").classList.remove("hidden");
  window.scrollTo(0,0);
  loadProducts();
}

/* =====================================================
   CLICK EN LISTAS (ABRIR / BORRAR)
===================================================== */

listsContainer?.addEventListener("click", async (e) => {

  const archiveBtn = e.target.closest(".archiveListBtn");
  if (archiveBtn) {
    e.stopPropagation();
    archiveBtn.disabled = true;
    try { await saveListToArchive(archiveBtn.dataset.id); }
    catch (error) { console.error("Error guardando lista:", error); alert("No se ha podido guardar la lista."); }
    finally { archiveBtn.disabled = false; }
    return;
  }

  // 🔥 Si se pulsa borrar
  const deleteBtn = e.target.closest(".deleteListBtn");
  if (deleteBtn) {
    listIdToDelete = deleteBtn.dataset.id;
    deleteListModal?.classList.remove("hidden");
    return;
  }

  // 🔥 Si se pulsa cualquier parte del bloque
  const card = e.target.closest(".shopping-list-card");
  if (card) {
    openList(card.dataset.id,card);
    listsContainer.classList.add("hidden");
  }

});


/* =====================================================
   CONFIRMAR BORRAR LISTA
===================================================== */

confirmDeleteListBtn?.addEventListener("click", async () => {

  if (!listIdToDelete) return;

  try {

    const productsSnap = await getDocs(
      collection(db, "shoppingLists", listIdToDelete, "products")
    );

    for (const productDoc of productsSnap.docs) {

      await deleteDoc(
        doc(db, "shoppingLists", listIdToDelete, "products", productDoc.id)
      );

    }

    await deleteDoc(doc(db, "shoppingLists", listIdToDelete));

    deleteListModal?.classList.add("hidden");
    listIdToDelete = null;

    // shopping-updated refresca una sola vez el listado y el resumen familiar.
    // shopping-lists-updated actualiza los selectores de otras secciones.
    window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
    window.dispatchEvent(new CustomEvent("micasa:shopping-lists-updated"));

  } catch (error) {
    console.error("Error eliminando lista:", error);
  }

});


/* =====================================================
   CANCELAR BORRAR LISTA
===================================================== */

cancelDeleteListBtn?.addEventListener("click", () => {

  deleteListModal?.classList.add("hidden");
  listIdToDelete = null;

});


/* =====================================================
   VOLVER A LISTAS
===================================================== */

const backToListsBtn = document.getElementById("backToListsBtn");

  backToListsBtn?.addEventListener("click", () => {

  document.getElementById("productsView")?.classList.add("hidden");
  document.getElementById("listsView")?.classList.remove("hidden");
  document.querySelector(".shopping-header")?.classList.remove("hidden");
  document.getElementById("shoppingScreenTitle")?.classList.remove("hidden");

  // 🔥 IMPORTANTE: mostrar el contenedor de listas
  const listsContainer = document.getElementById("listsContainer");
  listsContainer?.classList.remove("hidden");

  if (unsubscribeProducts) {
  unsubscribeProducts();
  unsubscribeProducts = null;
}

  currentListId = null;

  // 🔥 IMPORTANTE: volver a cargar las listas
  loadShoppingLists();

});


/* =====================================================
/* =====================================================
   CARGAR PRODUCTOS
===================================================== */

function escapeShoppingText(value = "") { return String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch])); }
let unsubscribeProducts = null;
const money = new Intl.NumberFormat("es-ES",{style:"currency",currency:"EUR"});
const ticketList = document.getElementById("shoppingList");

function loadProducts() {
  const listId = currentListId;
  if (!listId) return;
  if (unsubscribeProducts) unsubscribeProducts();
  ticketList.setAttribute("aria-busy","true");
  ticketList.innerHTML='<li class="ticket-empty">Cargando productos…</li>';
  document.getElementById("ticketProgressText").textContent="Cargando productos…";
  document.getElementById("totalPrice").textContent="—";
  const progress=document.getElementById("ticketProgress");
  progress.setAttribute("aria-valuenow","0"); progress.firstElementChild.style.width="0%";
  let wasComplete=null;
  unsubscribeProducts=onSnapshot(collection(db,"shoppingLists",listId,"products"),snapshot=>{
    if (listId!==currentListId) return;
    const products=snapshot.docs.map(record=>({...record.data(),id:record.id})).sort(compareProducts);
    const summary=summarizeProducts(products);
    const fragment=document.createDocumentFragment();
    for (const product of products) {
      const name=String(product.name || "Producto");
      const qty=String(product.qty ?? "1");
      const qtyLabel = /^\d+(?:[.,]\d+)?$/.test(qty) ? qty+" ud." : qty;
      const unit=Number(product.price)||0;
      const numericQty=Number.isFinite(Number(product.qty));
      const total=productLineTotal(product);
      const li=document.createElement("li");
      li.className="shopping-item ticket-item" + (product.completed?" is-completed":"");
      // Precio unitario y cantidad se conservan; el total se calcula sin una segunda consulta.
      li.innerHTML=`<button type="button" class="toggleCompleteBtn ticket-check" data-id="${escapeShoppingText(product.id)}" aria-pressed="${product.completed===true}" aria-label="${product.completed?"Volver a pendiente":"Marcar comprado"}: ${escapeShoppingText(name)}"><span aria-hidden="true">${product.completed?"✓":""}</span></button>
        <div class="ticket-product"><strong>${escapeShoppingText(name)}</strong><small>${escapeShoppingText(qtyLabel)}${unit>0?" · "+money.format(unit)+"/ud.":""}</small></div>
        <span class="ticket-line-price">${unit>0&&numericQty?money.format(total):"—"}</span>
        <button type="button" class="deleteProductBtn ticket-delete" data-id="${escapeShoppingText(product.id)}" aria-label="Eliminar ${escapeShoppingText(name)}" title="Eliminar producto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6"/></svg></button>`;
      fragment.append(li);
    }
    if (!products.length) {
      const empty=document.createElement("li"); empty.className="ticket-empty"; empty.textContent="Añade el primer producto de tu lista."; fragment.append(empty);
    }
    ticketList.replaceChildren(fragment);
    ticketList.setAttribute("aria-busy","false");
    const {completed,count}=summary;
    const percent=count?Math.round(completed/count*100):0;
    document.getElementById("ticketProgressText").textContent=count?`${completed} de ${count} ${count===1?"comprado":"comprados"} · ${count-completed} ${count-completed===1?"pendiente":"pendientes"}`:"0 productos";
    progress.setAttribute("aria-valuenow",String(percent)); progress.firstElementChild.style.width=percent+"%";
    document.getElementById("totalPrice").textContent=money.format(summary.total);
    const allDone=count>0 && completed===count;
    if (allDone&&wasComplete===false&&!document.getElementById("compraScreen").classList.contains("hidden")) showCompletedToast();
    wasComplete=allDone;
  },error=>{
    if(listId!==currentListId)return;
    console.error("Error consultando productos:",error);
    ticketList.innerHTML='<li class="ticket-empty">No se han podido cargar los productos. Vuelve a abrir la lista.</li>';
    ticketList.setAttribute("aria-busy","false");
  });
}

ticketList.addEventListener("click",async event=>{
  const button=event.target.closest(".toggleCompleteBtn,.deleteProductBtn");
  const listId=currentListId;
  if(!button||!listId||button.disabled)return;
  button.disabled=true;
  const ref=doc(db,"shoppingLists",listId,"products",button.dataset.id);
  try {
    if(button.classList.contains("toggleCompleteBtn")){
      const snap=await getDoc(ref);
      if(snap.exists()) await updateDoc(ref,{completed:!snap.data().completed});
    } else await deleteDoc(ref);
    window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
  } catch(error) {console.error("Error actualizando producto:",error);alert("No se ha podido actualizar el producto.");}
  finally {button.disabled=false;}
});
let completionTimer;
function hideCompletedToast() {
  clearTimeout(completionTimer);
  document.getElementById("completedModal").classList.add("hidden");
}
function showCompletedToast() {
  hideCompletedToast();
  document.getElementById("completedModal").classList.remove("hidden");
  completionTimer=setTimeout(hideCompletedToast,2400);
}
document.getElementById("closeCompletedModal").addEventListener("click",hideCompletedToast);
window.addEventListener("micasa:household-cleared",hideCompletedToast);

/* =====================================================
   AÑADIR PRODUCTO
===================================================== */

const openAddProductModalBtn = document.getElementById("openAddProductModal");
const addProductModal = document.getElementById("addProductModal");
const saveProductBtn = document.getElementById("saveProductBtn");
const closeAddProductModalBtn = document.getElementById("closeAddProductModal");

/* ABRIR MODAL */
openAddProductModalBtn?.addEventListener("click", () => {
  addProductModal?.classList.remove("hidden");
});

/* CERRAR MODAL */
closeAddProductModalBtn?.addEventListener("click", () => {
  addProductModal?.classList.add("hidden");
});

/* GUARDAR PRODUCTO */
saveProductBtn?.addEventListener("click", async () => {

  if (!currentListId) return;

  const nameInput = document.getElementById("productName");
  const qtyInput = document.getElementById("productQty");
  const priceInput = document.getElementById("productPrice");

  if (!nameInput.value || !qtyInput.value) {
    alert("Completa nombre y cantidad");
    return;
  }

  await addDoc(
    collection(db, "shoppingLists", currentListId, "products"),
    {
      name: nameInput.value,
      qty: qtyInput.value,
      price: priceInput.value || 0,
      completed: false,
      createdAt: serverTimestamp()
    }
  );

  nameInput.value = "";
  qtyInput.value = "1";
  priceInput.value = "";

  addProductModal.classList.add("hidden");

  window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
});
  // ======================================================
// ======================================================
//  TAREAS
// ======================================================

const tasksList = document.getElementById("tasksList");
const addTaskBtn = document.getElementById("addTaskBtn");
const taskInput = document.getElementById("taskInput");

// Activar botón si hay texto
taskInput.addEventListener("input", () => {
  addTaskBtn.disabled = taskInput.value.trim() === "";
});

// Cargar tareas
function loadTasks() {

  if (!currentHouseholdId) return;

  const list = document.getElementById("tasksList");
  if (!list) return;

  if (unsubscribeTasks) unsubscribeTasks();

  const q = query(
    collection(db, "households", currentHouseholdId, "tasks"),
    orderBy("createdAt", "desc")
  );

  unsubscribeTasks = onSnapshot(q, (snap) => {

    list.innerHTML = "";

    let pendingCount = 0;
    const tasks = [];

    snap.forEach(docu => {
      tasks.push({ id: docu.id, ...docu.data() });
    });

    tasks.sort((a, b) => a.completed - b.completed);

    tasks.forEach(task => {

      if (!task.completed) pendingCount++;

      const li = document.createElement("li");
      li.classList.add("task-item");

li.innerHTML = `
  <div class="task-label">
    <input type="checkbox" class="task-check" data-id="${task.id}" ${task.completed ? "checked" : ""}>
    <span class="${task.completed ? "task-done" : ""}">
      ${escapeShoppingText(task.title)}
    </span>
  </div>

  <button class="deleteTaskBtn" data-id="${task.id}">
    🗑
  </button>
`;

      list.appendChild(li);
    });

    const counter = document.getElementById("tasksCounter");
    if (counter) {
      counter.textContent =
        pendingCount === 0
          ? "Todo al día 🎉"
          : `${pendingCount} pendientes`;
    }

    // 🔥 Delegación de eventos (MUY IMPORTANTE)
    list.onclick = async (e) => {

      const check = e.target.closest(".task-check");
      if (check) {
        await updateDoc(
          doc(db, "households", currentHouseholdId, "tasks", check.dataset.id),
          { completed: check.checked }
        );
      }

      const deleteBtn = e.target.closest(".deleteTaskBtn");
      if (deleteBtn) {
        await deleteDoc(
          doc(db, "households", currentHouseholdId, "tasks", deleteBtn.dataset.id)
        );
      }

    };

  });

}





// Añadir tarea
addTaskBtn.addEventListener("click", async () => {

  const title = taskInput.value.trim();
  if (!title) return;

  await addDoc(
    collection(db, "households", currentHouseholdId, "tasks"),
    {
      title,
      completed: false,
      createdAt: serverTimestamp()
    }
  );

  taskInput.value = "";
  addTaskBtn.disabled = true;

  
});



// ======================================================
// ======================================================
//  DASHBOARD HOME (TIEMPO REAL)
// ======================================================

const memberTab = document.getElementById("memberTab");
const memberDropdown = document.getElementById("memberDropdown");

memberTab?.addEventListener("click", () => {
  memberDropdown?.classList.toggle("show");
});

// Cerrar al pulsar fuera
document.addEventListener("click", (e) => {
  if (!e.target.closest("#memberTab") && !e.target.closest("#memberDropdown")) {
    memberDropdown?.classList.remove("show");
  }
});



  // ======================================================
  //  INICIALIZAR
  // ======================================================
  showLogin();

});















































































