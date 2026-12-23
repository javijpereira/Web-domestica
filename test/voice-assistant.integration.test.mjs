import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dateKey, weekBounds } from "../js/voice-language.js";

test("asistente contextual con Firestore simulado: consultas, confirmación y escritura",async()=>{
 const today=dateKey(new Date()), week=dateKey(weekBounds(new Date()).start);
 const data={
  "users/u1":{name:"Javier"},"users/u2":{name:"Sara"},
  "households/h":{members:{u1:true,u2:true}},
  ["households/h/workSchedules/u1/days/"+today]:{shifts:[{name:"libre"}]},
  "households/h/workSchedules/u1":{annualQuotas:{[new Date().getFullYear()]:{holiday:10}}},
  "households/h/tasks/t1":{title:"Limpiar cocina",completed:false},
  ["households/h/menus/"+week]:{},
  "shoppingLists/l1":{name:"Mercadona",householdId:"h"},"shoppingLists/l2":{name:"Lidl",householdId:"h"},
  "shoppingLists/l3":{name:"Guardada",householdId:"h",archived:true},
 };
 const elements=new Map(), listeners=new Map();
 function element(){return {textContent:"",value:"",onclick:null,children:[],classList:{add(){},remove(){},toggle(){}},addEventListener(){},append(node){this.children.push(node)},replaceChildren(){this.children=[]}}}
 const $=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)};
 let eventDraft=null,counter=0;
 const ref=(...args)=>{const path=args.filter(a=>typeof a==="string"||a?.path).map(a=>a.path||a).join("/");return {path}};
 const doc=(...args)=>args.length===1&&args[0]?.path?{path:args[0].path+"/new"+(++counter)}:ref(...args);
 const snap=p=>({id:p.split("/").pop(),exists:()=>p in data,data:()=>data[p]});
 const getDocs=async r=>({docs:Object.keys(data).filter(p=>p.startsWith(r.path+"/")&&p.split("/").length===r.path.split("/").length+1).filter(p=>!r.filter||data[p][r.filter[0]]===r.filter[2]).map(snap)});
 const merge=(a,b)=>{for(const [k,v] of Object.entries(b))a[k]=v&&typeof v==="object"&&!Array.isArray(v)?merge(a[k]||{},v):v;return a;};
 globalThis.document={getElementById:$,createElement:element};
 globalThis.window={currentHouseholdId:"h",addEventListener:(name,cb)=>listeners.set(name,cb),dispatchEvent(){},micasaNavigateTo(){},micasaOpenAddEvent:(date,preset)=>{eventDraft={date,...preset}}};
 globalThis.__voiceMock={db:{},auth:{currentUser:{uid:"u1"}},doc,collection:ref,getDoc:async r=>snap(r.path),getDocs,query:(r,filter)=>({...r,filter}),where:(...p)=>p,
  addDoc:async(r,v)=>{data[r.path+"/new"+(++counter)]=v;},setDoc:async(r,v,o)=>{data[r.path]=o?.merge?merge(data[r.path]||{},v):v;},
  writeBatch:()=>{const ops=[];return {set:(r,v)=>ops.push([r,v]),commit:async()=>ops.forEach(([r,v])=>data[r.path]=v)}},
  serverTimestamp:()=>0,onAuthStateChanged:()=>{}};
 let src=await readFile(new URL("../js/voice-assistant.js",import.meta.url),"utf8");
 src=src.replace(/import\s*\{([^}]+)\}\s*from\s*"[^"]*(?:firebase\.js|firebase-firestore\.js|firebase-auth\.js)";/g,(_,names)=>"const {"+names+"}=globalThis.__voiceMock;");
 src=src.replace(/from "\.\/([^"]+)"/g,(_,file)=>"from "+JSON.stringify(new URL("../js/"+file,import.meta.url).href));
 const {runCommand}=await import("data:text/javascript;base64,"+Buffer.from(src+"\nexport {runCommand};").toString("base64"));
 const ask=async(raw,expected)=>{await runCommand(raw);assert.match($("voiceAssistantStatus").textContent,expected,raw)};
 await ask("¿Javi libra hoy?",/Javier libra/);
 await ask("¿y Sara?",/Sara no tiene turno registrado/);
 await ask("¿Cuántos festivos me quedan?",/10 disponibles/);
 await ask("¿Qué tareas tenemos pendientes?",/Limpiar cocina/);
 await ask("¿Qué necesito para hacer una tortilla de patatas?",/huevo.*patata/);
 await ask("Añade leche y huevos a Mercadona",/¿Lo guardo/);
 assert.equal(Object.keys(data).filter(k=>k.startsWith("shoppingLists/l1/products/")).length,0);
 await ask("sí",/he añadido leche, huevos/);
 assert.equal(Object.keys(data).filter(k=>k.startsWith("shoppingLists/l1/products/")).length,2);
 await ask("Añade pan",/En qué lista/i);
 await ask("Lidl",/¿Lo guardo/);
 await ask("cancelar",/no he guardado/);
 assert.equal(Object.keys(data).filter(k=>k.startsWith("shoppingLists/l2/products/")).length,0);
 await ask("Apunta dentista mañana a las cinco",/mañana o de la tarde/);
 await ask("de la tarde",/Te he preparado/);
 assert.equal(eventDraft.time,"17:00");assert.equal(eventDraft.title,"dentista");
 await ask("Pon lasaña para cenar mañana",/lasaña para cenar/);
 await ask("sí",/He apuntado lasaña/);
 assert.ok(Object.values(data).some(x=>Object.values(x).some(y=>y?.dinner==="lasaña")));
 await ask("Añade una tarea de limpiar el garaje",/¿Lo guardo/);
 await ask("sí",/tarea ya está apuntada/);
 assert.ok(Object.values(data).some(x=>x.title==="limpiar el garaje"));
 // Descartar confirmaciones de una sesión anterior.
 await ask("Añade plátanos a Mercadona",/¿Lo guardo/);
 listeners.get("micasa:household-cleared")();
 await ask("sí",/No he entendido/);
 assert.equal(Object.values(data).filter(x=>x.name==="plátanos").length,0);
 delete globalThis.window;delete globalThis.document;delete globalThis.__voiceMock;
});
