// Una sola suscripción de eventos por hogar, compartida por Inicio y Calendario.
import { db } from "../firebase.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let stop = null;
let generation = 0;
let state = { householdId:null, status:"idle", events:[] };
const listeners = new Set();

function publish(next) {
  state = next;
  for (const listener of listeners) {
    try { listener(state); } catch (error) { console.error("Error mostrando eventos:",error); }
  }
}

export function getEventsState() { return state; }

export function subscribeHouseholdEvents(listener) {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}

export function startHouseholdEvents(householdId, { retry = false } = {}) {
  if (!householdId) return resetHouseholdEvents();
  if (state.householdId === householdId && state.status !== "idle" && !retry) return;
  if (stop) stop();
  const token = ++generation;
  const previous = state.householdId === householdId ? state.events : [];
  publish({ householdId, status:"loading", events:previous });
  stop = onSnapshot(collection(db,"households",householdId,"events"), snapshot => {
    if (token !== generation) return;
    const events = snapshot.docs.map(record => ({ ...record.data(), id:record.id }))
      .filter(event => /^\d{4}-\d{2}-\d{2}$/.test(event.date || ""))
      .sort((a,b) => `${a.date} ${a.time || ""}`.localeCompare(`${b.date} ${b.time || ""}`));
    publish({ householdId, status:"ready", events });
  }, error => {
    if (token !== generation) return;
    console.error("No se pudieron cargar los eventos:", error);
    publish({ householdId, status:"error", events:state.events });
  });
}

export function resetHouseholdEvents() {
  ++generation;
  if (stop) stop();
  stop = null;
  publish({ householdId:null, status:"idle", events:[] });
}
