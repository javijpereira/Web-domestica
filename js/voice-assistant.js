import { db, auth } from "../firebase.js";
import { collection, doc, getDoc, getDocs, addDoc, setDoc, writeBatch, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { classifyShift, summarizeWorkDays, validQuota } from "./work-summary.js";
import { clean, norm, dateKey, fromKey, midnight, plusDays, weekBounds, dayLabel, dayKeys, parseDate, parseRange, parseTime, parseProducts, intentOf } from "./voice-language.js?v=2.8";
import { analyzeMeal, findLocalRecipes, uniqueIngredients } from "./recipe-engine.js?v=2.8";

const $=id=>document.getElementById(id);
const panel=$("voiceAssistantPanel"), status=$("voiceAssistantStatus"), transcript=$("voiceAssistantTranscript"), actions=$("voiceAssistantActions");
const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
let recognition=null,busy=false,pending=null,session=0;
let context={};
const hid=()=>window.currentHouseholdId;
const active=(stamp,home,user)=>stamp===session&&home===hid()&&user===auth.currentUser?.uid;
const today=()=>midnight(new Date());
const displayDay=d=>dayLabel(d);
const sameDay=r=>dateKey(r.start)===dateKey(r.end);
const period=r=>sameDay(r)?"el "+displayDay(r.start):"del "+displayDay(r.start)+" al "+displayDay(r.end);
const nameOf=p=>p.name||p.displayName||"Miembro";
function clearActions(){actions.replaceChildren();actions.classList.add("hidden");}
function say(message){
 if(!message)return;
 status.textContent=message;
 if("speechSynthesis" in window){
  try{window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(message);u.lang="es-ES";u.rate=.98;
   const voices=window.speechSynthesis.getVoices();const voice=voices.find(v=>v.lang==="es-ES"&&/natural|enhanced|premium/i.test(v.name))||voices.find(v=>v.lang==="es-ES");if(voice)u.voice=voice;
   window.speechSynthesis.speak(u);
  }catch(_){}
 }
}
function setButtons(buttons){
 clearActions();
 for(const [label,onclick] of buttons){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=onclick;actions.append(b);}
 actions.classList.toggle("hidden",!buttons.length);
}
function cancelPending(){pending=null;clearActions();}
function confirmDraft(message,execute){
 pending={kind:"confirm",execute,home:hid(),user:auth.currentUser?.uid};
 setButtons([["Confirmar",()=>runCommand("sí")],["Cancelar",()=>runCommand("cancelar")]]);
 return message+" ¿Lo guardo?";
}
function rangeFor(raw,defaultRange=null,follow=false){
 const r=parseRange(raw,new Date(),follow?context.range:null);
 if(r){context.range={start:dateKey(r.start),end:dateKey(r.end),date:sameDay(r)?dateKey(r.start):null};return r;}
 if(follow&&context.range)return {start:fromKey(context.range.start),end:fromKey(context.range.end)};
 return defaultRange||{start:today(),end:today()};
}
async function members(){
 const home=hid();const cached=window.micasaGetFamilyMembers?.(home);if(cached?.length)return cached;
 const snap=await getDoc(doc(db,"households",home));
 return (await Promise.all(Object.keys(snap.data()?.members||{}).map(async uid=>{
  const u=await getDoc(doc(db,"users",uid));return u.exists()?{...u.data(),uid}:null;
 }))).filter(Boolean);
}
function matchPerson(list,raw){
 const t=" "+norm(raw)+" ";
 if(/\b(yo|me quedan|me queda|mi horario|mis turnos|mis festivos|mis vacaciones|cuanto me|cuantos me|cuantas me|trabajo yo|libro yo)\b/.test(t))return list.find(p=>p.uid===auth.currentUser?.uid);
 const found=list.filter(p=>{
  const n=norm(nameOf(p)), words=n.split(" ").filter(w=>w.length>2);
  return t.includes(" "+n+" ")||words.some(w=>t.includes(" "+w+" ")||(w==="javier"&&t.includes(" javi "))||(w==="francisco"&&t.includes(" paco ")));
 });
 return found.length===1?found[0]:null;
}
async function workRecords(p){
 const snap=await getDocs(collection(db,"households",hid(),"workSchedules",p.uid,"days"));
 return Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));
}
const shiftsOf=record=>(Array.isArray(record?.shifts)?record.shifts:[]).filter(s=>s.name);
function shiftDescription(shifts){
 return shifts.map(s=>s.name+(s.start&&s.end?" de "+s.start+" a "+s.end:"")).join(" y ");
}
async function answerWork(raw,follow=false,kind="work"){
 const list=await members(), t=norm(raw);
 const multiple=/\b(todos|todas|familia|quien|quienes|trabajan|libran)\b/.test(t) || (kind==="notes"&&!matchPerson(list,raw));
 const person=matchPerson(list,raw)||(follow?list.find(p=>p.uid===context.person):null)||(list.length===1?list[0]:null);
 if(!person&&!multiple){pending={kind:"person",intent:kind,raw};return "¿De quién quieres consultar el calendario? "+list.map(nameOf).join(", ")+".";}
 if(person)context.person=person.uid;
 if(kind==="quota"){
  const p=person;if(!p)return "Dime de qué miembro quieres consultar los cupos.";
  const requestedRange=parseRange(raw);
  const year=Number(t.match(/\b20\d{2}\b/)?.[0]||requestedRange?.start.getFullYear()||new Date().getFullYear());
  const [records,cfg]=await Promise.all([workRecords(p),getDoc(doc(db,"households",hid(),"workSchedules",p.uid))]);
  const range=parseRange(raw),summary=summarizeWorkDays(records,year,range&&range.start.getMonth()===range.end.getMonth()&&!/anu|ano/.test(t)?range.start.getMonth()+1:null);
  const annual=summarizeWorkDays(records,year);
  const q=cfg.data()?.annualQuotas?.[year]||{};
  const types=[["holiday","festivos"],["personal","asuntos propios"],["vacation","vacaciones"],["free","libres"],["work","de trabajo"]];
  const selected=types.filter(([key,label])=>t.includes(label)||key==="work"&&/trabaj/.test(t)||key==="holiday"&&/festiv/.test(t));
  return nameOf(p)+": "+(selected.length?selected:types).map(([key,label])=>{
   const limit=validQuota(q[key]),used=annual.dates[key].length;
   if(key==="holiday"||key==="personal")return limit===null?`${used} ${label} registrados en ${year}, sin cupo configurado`:`${used} ${label} registrados de ${limit}; ${Math.max(0,limit-used)} disponibles`+(used>limit?` (${used-limit} por encima del cupo)`:"");
   return `${summary.dates[key].length} días ${label} registrados`;
  }).join("; ")+".";
 }
 const next=/\b(cuando|proximo|proxima|siguiente)\b/.test(t)&&!parseRange(raw);
 const fallback=next?{start:today(),end:plusDays(today(),60)}:kind==="notes"?{start:today(),end:plusDays(today(),7)}:{start:today(),end:today()};
 const range=rangeFor(raw,fallback,follow);
 const isRest=/\b(libra|libran|librar|libres?|descansa|descanso)\b/.test(t), isWork=/\b(trabaj[a-z]*|horario)\b/.test(t)&&!isRest;
 const wanted=isRest?"free":isWork?"work":/vacacion/.test(t)?"vacation":/festiv/.test(t)?"holiday":/asuntos propios/.test(t)?"personal":null;
 if(!follow||wanted)context.workCategory=wanted;
 const category=wanted||(follow?context.workCategory:null);
 const answers=await Promise.all((multiple?list:[person]).map(async p=>{
  const records=await workRecords(p), rows=Object.entries(records).filter(([date])=>date>=dateKey(range.start)&&date<=dateKey(range.end)).sort(([a],[b])=>a.localeCompare(b));
  if(kind==="notes")return nameOf(p)+": "+(rows.filter(([,v])=>v.note).map(([date,v])=>displayDay(fromKey(date))+": "+v.note).join("; ")||"no tiene notas registradas "+period(range))+".";
  if(sameDay(range)){
   const record=records[dateKey(range.start)],shifts=shiftsOf(record);
   if(!shifts.length)return nameOf(p)+" no tiene turno registrado "+period(range)+".";
   const categories=shifts.map(s=>classifyShift(s.name));
   if(category==="free"&&categories.includes("free"))return nameOf(p)+" libra "+period(range)+".";
   return nameOf(p)+" tiene "+shiftDescription(shifts)+" "+period(range)+".";
  }
  const matches=rows.filter(([,rec])=>shiftsOf(rec).some(s=>!category||classifyShift(s.name)===category));
  if(!matches.length)return "No encuentro "+(category==="free"?"días libres":category==="work"?"jornadas de trabajo":"turnos")+" registrados para "+nameOf(p)+" "+period(range)+".";
  const chosen=next?matches.slice(0,1):matches.slice(0,15);
  return nameOf(p)+": "+chosen.map(([date,v])=>displayDay(fromKey(date))+", "+shiftDescription(shiftsOf(v))).join("; ")+(matches.length>15&&!next?`. Hay ${matches.length-15} días más registrados.`:"")+".";
 }));
 return answers.join(" ");
}
async function answerEvents(raw,follow=false,providedRange=null){
 const range=providedRange||rangeFor(raw,{start:today(),end:today()},follow);
 const snap=await getDocs(collection(db,"households",hid(),"events"));
 const events=snap.docs.map(d=>d.data()).filter(e=>e.date>=dateKey(range.start)&&e.date<=dateKey(range.end)).sort((a,b)=>(a.date+" "+(a.time||"")).localeCompare(b.date+" "+(b.time||"")));
 if(!events.length)return "No hay eventos apuntados "+period(range)+".";
 return `Tenéis ${events.length} ${events.length===1?"evento":"eventos"} ${period(range)}: `+events.slice(0,12).map(e=>(e.shortTitle||e.description||"Evento")+", "+displayDay(fromKey(e.date))+(e.time?" a las "+e.time:"")).join("; ")+(events.length>12?". Hay más en el calendario":"")+".";
}
async function menuData(date){
 const start=weekBounds(date).start,snap=await getDoc(doc(db,"households",hid(),"menus",dateKey(start)));
 return snap.data()||{};
}
async function answerMenu(raw,follow=false,providedRange=null){
 const t=norm(raw),range=providedRange||rangeFor(raw,/\b(menu|menus)\b/.test(t)&&!/\b(hoy|manana|ayer)\b/.test(t)?weekBounds(today()):{start:today(),end:today()},follow);
 let type=/\b(cena|cenar|cenamos)\b/.test(t)?"dinner":/\b(comida|comer|comemos|almuerzo)\b/.test(t)?"lunch":null;
 if(!type&&follow)type=context.mealType;
 context.mealType=type;
 if(/\bdesayuno\b/.test(t))return "El menú de MiCasa guarda comidas y cenas, no desayunos.";
 if(plusDays(range.start,31)<range.end)return "Puedo consultarte hasta un mes de menú. Dime qué semana te interesa.";
 const cache={}, out=[];
 for(let d=range.start;d<=range.end;d=plusDays(d,1)){
  const key=dateKey(weekBounds(d).start);if(!cache[key])cache[key]=await menuData(d);
  const m=cache[key][dayKeys[d.getDay()]]||{};
  if(type)out.push(`${displayDay(d)}: ${m[type]||"sin "+(type==="lunch"?"comida":"cena")+" apuntada"}`);
  else out.push(`${displayDay(d)}: para comer ${m.lunch||"sin apuntar"}, para cenar ${m.dinner||"sin apuntar"}`);
 }
 return (sameDay(range)?"En el menú, ":"Así está el menú: ")+out.join("; ")+".";
}
async function lists(includeArchived=false){
 const snap=await getDocs(query(collection(db,"shoppingLists"),where("householdId","==",hid())));
 return snap.docs.map(d=>({id:d.id,...d.data()})).filter(l=>includeArchived||l.archived!==true);
}
function findList(all,raw,allowContext=false){
 const t=" "+norm(raw)+" ";
 const match=all.filter(l=>norm(l.name)&&t.includes(" "+norm(l.name)+" ")).sort((a,b)=>b.name.length-a.name.length);
 if(match.length)return match[0];
 if(allowContext&&context.list)return all.find(l=>l.id===context.list);
 const current=window.micasaGetCurrentListId?.();
 return all.find(l=>l.id===current)||(all.length===1?all[0]:null);
}
async function answerShop(raw,follow=false){
 const all=await lists(/\b(guardadas|archivadas)\b/.test(norm(raw)));
 const t=norm(raw);
 if(/\b(listas (guardadas|archivadas))\b/.test(t)){const archived=all.filter(x=>x.archived);return archived.length?"Tienes guardadas "+archived.map(l=>l.name).join(", ")+".":"No hay listas guardadas.";}
 if(!all.length)return "Todavía no tienes listas activas de la compra.";
 const selected=findList(all,raw,follow);
 const allMode=/\b(todas|total|cuantas listas|que listas|listas activas)\b/.test(t)||!selected;
 const targets=allMode?all:[selected];if(selected)context.list=selected.id;
 const results=await Promise.all(targets.map(async l=>{
  const snap=await getDocs(collection(db,"shoppingLists",l.id,"products"));
  const products=snap.docs.map(d=>d.data()).filter(p=>!p.completed);
  if(/\b(coste|precio|cuanto cuesta|total en euros|gasto)\b/.test(t)){
   const total=products.reduce((v,p)=>v+(Number(p.price)||0)*(Number(p.qty)||0),0);
   return l.name+": "+total.toLocaleString("es-ES",{style:"currency",currency:"EUR"})+" de productos pendientes con precio y cantidad numérica";
  }
  return l.name+": "+(products.length?products.length+" pendientes ("+products.map(p=>(p.qty||"1")+" "+p.name).join(", ")+")":"ningún producto pendiente");
 }));
 return results.join("; ")+".";
}
function removeListSuffix(raw,list){
 let value=String(raw).replace(/\s+(?:por favor)[.!?]*$/i,"").trim();
 const suffix=value.match(/\s+(?:a|en|de|para)\s+(?:la\s+)?(?:lista(?:\s+de)?\s+)?(.+)$/i);
 if(suffix&&list&&norm(suffix[1])===norm(list.name))value=value.slice(0,suffix.index);
 return value.replace(/\s+(?:a|en|para)\s+(?:la\s+)?lista(?:\s+de\s+la\s+compra)?[.!?]*$/i,"").trim();
}
async function stageShop(raw,products=null,follow=false,chosen=null){
 const all=await lists();
 if(!all.length)return "Primero crea una lista en Compras.";
 const explicit=all.filter(l=>norm(l.name)&&(" "+norm(raw)+" ").includes(" "+norm(l.name)+" ")).sort((a,b)=>b.name.length-a.name.length)[0];
 const requested=String(raw).match(/\s+(?:a|en)\s+(?:la\s+)?lista\s+de\s+(.+)$/i);
 if(requested&&!explicit&&!chosen&&!/^la compra$/i.test(requested[1]))return "No encuentro esa lista activa. Tienes "+all.map(l=>l.name).join(", ")+".";
 const list=chosen||explicit||findList(all,raw,follow);
 if(!products){
  if(/\bingredientes\b/.test(norm(raw))&&context.ingredients?.length)products=context.ingredients.map(name=>({name,qty:"1"}));
  else {
   const value=removeListSuffix(raw,list);
   // Si se indicó una lista desconocida, no tratarla como parte del producto.
   if(!list&&/\s+(?:a|en)\s+(?:la\s+)?lista\s+de\s+/i.test(value))return "No encuentro esa lista activa. Tienes "+all.map(l=>l.name).join(", ")+".";
   products=parseProducts(value);
  }
 }
 if(products.length>100)return "Hay demasiados productos para una sola orden. Divídela en varias peticiones.";
 if(!products.length||products.every(p=>/^(la )?lista( de la compra)?$/i.test(p.name))){pending={kind:"products",list};return "¿Qué productos quieres añadir?";}
 if(!list){
  pending={kind:"list",products};
  setButtons(all.map(l=>[l.name||"Lista",()=>runCommand(l.name)]));
  return "¿En qué lista los pongo? "+all.map(l=>l.name).join(", ")+".";
 }
 context.list=list.id;
 const home=hid(),user=auth.currentUser?.uid,stamp=session;
 return confirmDraft("Voy a añadir "+products.map(p=>p.qty+" "+p.name).join(", ")+" a "+list.name+".",async()=>{
  const latest=await getDoc(doc(db,"shoppingLists",list.id));
  if(!active(stamp,home,user)||!latest.exists()||latest.data().householdId!==home||latest.data().archived===true)throw Error("Lista no disponible");
  const batch=writeBatch(db),ref=collection(db,"shoppingLists",list.id,"products");
  for(const p of products)batch.set(doc(ref),{...p,price:0,completed:false,createdAt:serverTimestamp(),source:"voice"});
  await batch.commit();
  window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
  return "Listo, he añadido "+products.map(p=>p.name).join(", ")+" a "+list.name+".";
 });
}
function eventTitle(raw){
 return String(raw).replace(/^\s*(?:por favor\s+)?(?:añade(?:me)?|anade(?:me)?|agrega(?:me)?|crea(?:me)?|apunta(?:me)?|programa|agenda|pon(?:me)?)\s+/i,"")
 .replace(/^(?:un|una)\s+/i,"").replace(/^evento\s*(?:de|para|llamado)?\s*/i,"")
 .replace(/\s+(?:el\s+|este\s+|para\s+(?:el\s+)?)?(?:pasado mañana|mañana|manana|hoy|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|\d{1,2}\s+de\s+\w+|\d{1,2}[/-]\d{1,2}(?:[/-]\d{4})?|\d{4}-\d{2}-\d{2}|día\s+\d+).*$/i,"")
 .replace(/\s+a las?\s+.*$/i,"").replace(/\s+por favor.*$/i,"").trim();
}
function stageEvent(raw,draft={}){
 const title=eventTitle(raw);
 if(!draft.title&&title&&!parseDate(title)&&!/^(cita|evento|un evento|una cita)$/i.test(title)&&!/^a las?/i.test(title))draft.title=title;
 const date=draft.ambiguousTime&&/^(de la )?manana$/.test(norm(raw))?null:parseDate(raw);if(date)draft.date=dateKey(date);
 const time=parseTime(raw);
 if(time){
  const ambiguous=+time.slice(0,2)>0&&+time.slice(0,2)<12&&!/\b(de la manana|de la tarde|de la noche|am|pm)\b/.test(clean(raw))&&!/\d{1,2}[:.]\d{2}/.test(raw);
  if(ambiguous){draft.ambiguousTime=time;delete draft.time;}else {draft.time=time;delete draft.ambiguousTime;}
 }
 if(draft.ambiguousTime&&/\b(tarde|noche|manana)\b/.test(norm(raw))&&!date){
  const h=Number(draft.ambiguousTime.slice(0,2))+( /tarde|noche/.test(norm(raw))?12:0);draft.time=String(h).padStart(2,"0")+draft.ambiguousTime.slice(2);delete draft.ambiguousTime;
 }
 if(draft.ambiguousTime&&/^(de la )?manana$/.test(norm(raw))){draft.time=draft.ambiguousTime;delete draft.ambiguousTime;}
 if(!draft.title){pending={kind:"event",draft};return "¿Qué evento quieres apuntar?";}
 if(!draft.date){pending={kind:"event",draft};return "¿Qué día será "+draft.title+"?";}
 if(!draft.time){pending={kind:"event",draft};return draft.ambiguousTime?"¿A las "+Number(draft.ambiguousTime.slice(0,2))+" de la mañana o de la tarde?":"¿A qué hora será "+draft.title+"?";}
 cancelPending();
 panel.classList.add("hidden");
 window.micasaNavigateTo?.("calendarScreen");
 window.micasaOpenAddEvent?.(draft.date,{title:draft.title,description:draft.title,time:draft.time});
 return "Te he preparado "+draft.title+" para el "+displayDay(fromKey(draft.date))+" a las "+draft.time+". Revisa los detalles y toca Guardar evento.";
}
async function stageTask(raw){
 const title=raw.replace(/^.*?\btareas?\s*(?:de|para|llamada|que)?\s*/i,"").trim();
 if(!title){pending={kind:"task"};return "¿Qué tarea quieres añadir?";}
 const home=hid(),stamp=session,user=auth.currentUser?.uid;
 return confirmDraft("Voy a apuntar la tarea «"+title+"».",async()=>{
  if(!active(stamp,home,user))throw Error("Sesión modificada");
  await addDoc(collection(db,"households",home,"tasks"),{title,completed:false,createdAt:serverTimestamp()});
  return "Perfecto, la tarea ya está apuntada.";
 });
}
async function stageMenu(raw,draft={}){
 const t=norm(raw),date=parseDate(raw);
 if(date)draft.date=dateKey(date);
 if(/\b(cena|cenar)\b/.test(t))draft.type="dinner";
 else if(/\b(comida|comer)\b/.test(t))draft.type="lunch";
 if(!draft.name){
  let name=raw.replace(/^\s*(?:pon(?:me)?|añade(?:me)?|anade(?:me)?|apunta(?:me)?|agrega(?:me)?)\s+/i,"")
   .replace(/^(?:en\s+)?(?:el\s+)?(?:menú|menu|comida|cena)\s*(?:de|del|para|:)?\s*/i,"")
   .replace(/\s+(?:para|de|el|este|en|hoy|mañana|manana|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\s*(?:(?:la|el|comer|cenar|comida|cena|menú|menu|hoy|mañana|manana|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\s*)+.*$/i,"").trim();
  if(name&&!parseDate(name)&&!/^(comida|cena|comer|cenar|menu)$/i.test(name))draft.name=name;
 }
 if(!draft.name){pending={kind:"menu",draft};return "¿Qué plato quieres poner en el menú?";}
 if(!draft.date){pending={kind:"menu",draft};return "¿Para qué día?";}
 if(!draft.type){pending={kind:"menu",draft};return "¿Para comer o para cenar?";}
 const home=hid(),user=auth.currentUser?.uid,stamp=session,day=fromKey(draft.date),key=dayKeys[day.getDay()],week=dateKey(weekBounds(day).start);
 const detail=analyzeMeal(draft.name);
 return confirmDraft("Voy a poner "+draft.name+" para "+(draft.type==="lunch"?"comer":"cenar")+" el "+displayDay(day)+".",async()=>{
  if(!active(stamp,home,user))throw Error("Sesión modificada");
  await setDoc(doc(db,"households",home,"menus",week),{[key]:{[draft.type]:draft.name},recipeDetails:{[key+"_"+draft.type]:{name:draft.name,ingredients:detail.uncertain?[]:detail.ingredients,source:"MiCasa"}}},{merge:true});
  window.dispatchEvent(new CustomEvent("micasa:menu-updated"));window.micasaRefreshMenu?.();
  return "He apuntado "+draft.name+" en el menú.";
 });
}
function answerRecipe(raw){
 const t=norm(raw);
 let name=raw.replace(/^.*?\b(?:ingredientes(?:\s+(?:para|de))?|recetas?(?:\s+(?:de|para|con))?|cocinar(?:\s+con)?|hacer|preparar|ideas(?:\s+para)?)\s*/i,"").replace(/^(?:un|una|el|la)\s+/i,"").replace(/[?¿!.]+$/g,"").trim();
 name=name.replace(/^(?:para\s+)?(?:hacer|preparar|cocinar)\s+(?:un |una |el |la )?/i,"");
 if(!name||/^(para |con )?$/.test(name))name=context.recipe||"";
 if(!name)return "Dime qué plato quieres preparar o qué ingredientes tienes.";
 if(/\b(que puedo|ideas|recetas con|cocinar con)\b/.test(t)){const matches=findLocalRecipes(name);return matches.length?"Se me ocurren "+matches.slice(0,6).map(r=>r.name).join(", ")+". ¿Te interesa alguna? Pídeme sus ingredientes.":"No encuentro una idea con esos ingredientes en el catálogo local. Puedes buscar online desde Menú.";}
 if(norm(name)==="tortilla"){context.recipe="tortilla de patatas";return "¿Te refieres a tortilla de patatas, francesa o de otro tipo? Dime cuál y te digo los ingredientes.";}
 const detail=analyzeMeal(name);
 if(!detail.ingredients.length)return "No tengo una receta fiable para "+name+". Puedes buscarla online desde el menú semanal.";
 context.recipe=name;context.ingredients=detail.ingredients;
 setButtons([["Añadir ingredientes",()=>runCommand("añade los ingredientes a la lista")],["Buscar recetas",()=>{window.micasaNavigateTo?.("menuScreen");requestAnimationFrame(()=>{$("enterMenuBtn")?.click();$("ingredientInput").value=name;$("openRecipeFinder")?.click();$("searchOnlineRecipesBtn")?.click();});panel.classList.add("hidden");}]]);
 return "Para "+name+" necesitarías "+detail.ingredients.join(", ")+". "+(detail.uncertain?"Es una propuesta aproximada; revisa la receta y las cantidades.":"Ajusta las cantidades según las raciones.")+" Si quieres, los añado a la compra.";
}
async function overview(raw,follow=false){
 const range=rangeFor(raw,{start:today(),end:today()},follow);
 const [events,menu,taskSnap]=await Promise.all([answerEvents(raw,false,range),answerMenu(raw,false,range),getDocs(collection(db,"households",hid(),"tasks"))]);
 return events+" "+menu+" Tenéis "+taskSnap.docs.filter(d=>!d.data().completed).length+" tareas pendientes.";
}
async function runCommand(raw){
 raw=String(raw||"").trim();if(!raw||busy)return;
 if(!hid()||!auth.currentUser){say("Inicia sesión para que pueda consultar los datos de casa.");return;}
 const stamp=session,home=hid(),user=auth.currentUser.uid;
 busy=true;transcript.textContent="«"+raw+"»";transcript.classList.remove("hidden");
 const t=norm(raw);
 try{
  let result,follow=/^(y\b|tambien\b|ese dia|esa semana|el\b|para\b)/.test(t);
  if(/^(cancelar|cancela|no|dejalo|olvidalo)$/.test(t)){cancelPending();result="De acuerdo, no he guardado nada.";}
  else if(pending){
   const draft=pending;pending=null;clearActions();
   if(draft.kind==="confirm"){
    if(/^(si|si por favor|confirmar|confirma|vale|de acuerdo|guardalo|adelante|hazlo|anadelos)$/.test(t)&&draft.home===home&&draft.user===user)result=await draft.execute();
    else {pending=draft;setButtons([["Confirmar",()=>runCommand("sí")],["Cancelar",()=>runCommand("cancelar")]]);result="¿Confirmas la operación pendiente? Di sí o cancelar.";}
   }
   else if(draft.kind==="list"){const all=await lists(),list=findList(all,raw);result=list?await stageShop(raw,draft.products,false,list):"No encuentro esa lista. "+all.map(l=>l.name).join(", ")+".";if(!list)pending=draft;}
   else if(draft.kind==="products")result=await stageShop(raw,parseProducts(raw),false,draft.list);
   else if(draft.kind==="event")result=stageEvent(raw,draft.draft);
   else if(draft.kind==="menu")result=await stageMenu(raw,draft.draft);
   else if(draft.kind==="task")result=await stageTask("tarea "+raw);
   else if(draft.kind==="person"){result=await answerWork(draft.raw+" "+raw,true,draft.intent);context.last=draft.intent;}
  }else{
   clearActions();
   let intent=intentOf(raw);
   if(follow&&context.last&&(!intent||intent==="family"))intent=context.last;
   if(!intent&&context.last&&parseRange(raw)) {intent=context.last;follow=true;}
   if(!intent&&["work","quota","notes"].includes(context.last)&&matchPerson(await members(),raw)){intent=context.last;follow=true;}
   if(!intent&&context.last==="recipe"&&findLocalRecipes(raw).length)intent="recipe";
   if(!intent&&/^(que tiene|que hace|como trabaja)\b/.test(t))intent="work";
   // Una orden de compra que solo cita el nombre de una lista (también listas personalizadas).
   if(intent==="shop_add"&&parseDate(raw)&&/\b(a las?|cita|evento)\b/.test(t))intent="event_add";
   switch(intent){
    case "work":case "quota":case "notes":result=await answerWork(raw,follow,intent);break;
    case "events":result=await answerEvents(raw,follow);break;
    case "menu":result=await answerMenu(raw,follow);break;
    case "overview":result=await overview(raw,follow);break;
    case "shop_read":result=await answerShop(raw,follow);break;
    case "shop_add":result=await stageShop(raw,null,follow);break;
    case "event_add":result=stageEvent(raw);break;
    case "task_add":result=await stageTask(raw);break;
    case "menu_add":result=await stageMenu(raw);break;
    case "recipe":result=answerRecipe(raw);break;
    case "tasks":{const snap=await getDocs(collection(db,"households",home,"tasks"));const all=snap.docs.map(d=>d.data());const completed=/\b(hechas|completadas|terminadas)\b/.test(t);const tasks=all.filter(x=>Boolean(x.completed)===completed);result=tasks.length?(completed?"Tareas terminadas: ":"Quedan "+tasks.length+" tareas: ")+tasks.map(x=>x.title).join("; ")+".":completed?"No hay tareas completadas.":"¡Todo al día! No quedan tareas pendientes.";break;}
    case "family":{const people=await members();result="En casa sois "+people.map(nameOf).join(", ")+". Puedes preguntarme por sus horarios o notas.";break;}
    default:result="No he entendido del todo la petición. Puedo consultar comidas, compras, eventos, tareas, turnos, notas y cupos, o ayudarte a apuntar cosas. Prueba «¿Qué tenemos mañana?»";
   }
   if(intent)context.last=intent;
  }
  if(active(stamp,home,user))say(result);
 }catch(error){console.error("Asistente MiCasa",error);if(active(stamp,home,user))say("No he podido completar la petición. Comprueba la conexión o los permisos e inténtalo otra vez.");}
 finally{if(stamp===session)busy=false;}
}

$("voiceAssistantToggle")?.addEventListener("click",()=>panel.classList.toggle("hidden"));
$("voiceShoppingBtn")?.addEventListener("click",()=>{panel.classList.remove("hidden");$("voiceCommandText")?.focus();});
$("voiceAssistantClose")?.addEventListener("click",()=>{panel.classList.add("hidden");window.speechSynthesis?.cancel();});
$("voiceTextSubmit")?.addEventListener("click",()=>{const input=$("voiceCommandText");if(!busy&&input.value.trim()){const value=input.value;input.value="";runCommand(value);}});
$("voiceCommandText")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("voiceTextSubmit").click();}});
$("voiceStartBtn")?.addEventListener("click",()=>{
 if(!SpeechRecognition){say("Este navegador no permite dictar por voz. Puedes escribir la misma petición.");return;}
 if(busy)return;
 window.speechSynthesis?.cancel();
 if(!recognition){
  recognition=new SpeechRecognition();recognition.lang="es-ES";recognition.interimResults=false;recognition.maxAlternatives=3;
  recognition.onresult=e=>{const alternatives=Array.from(e.results[0]||[]);const best=pending?alternatives[0]:alternatives.find(a=>intentOf(a.transcript))||alternatives[0];if(best)runCommand(best.transcript);};
  recognition.onerror=e=>say(e.error==="not-allowed"?"No tengo permiso para usar el micrófono. Actívalo en el navegador.":"No te he entendido. ¿Puedes repetirlo?");
  recognition.onend=()=>{$("voiceStartBtn").disabled=false;$("voiceStartBtn").textContent="🎙 Hablar";};
 }
 try{$("voiceStartBtn").disabled=true;$("voiceStartBtn").textContent="Escuchando…";status.textContent="Te escucho.";recognition.start();}
 catch(error){$("voiceStartBtn").disabled=false;$("voiceStartBtn").textContent="🎙 Hablar";say("Espera un momento antes de volver a hablar.");}
});
function reset(){++session;context={};pending=null;busy=false;clearActions();transcript.textContent="";transcript.classList.add("hidden");window.speechSynthesis?.cancel();try{recognition?.abort();}catch(_){}panel.classList.add("hidden");}
window.addEventListener("micasa:household-ready",()=>{reset();$("voiceAssistant").classList.remove("hidden");status.textContent="Estoy listo. ¿Qué necesitas saber o apuntar en casa?";});
window.addEventListener("micasa:household-cleared",()=>{reset();$("voiceAssistant").classList.add("hidden");});
onAuthStateChanged(auth,user=>{if(!user){reset();$("voiceAssistant").classList.add("hidden");}});





