export const clean = v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim();
export const norm = v=>clean(v).replace(/[¿?¡!.,;:]/g," ").replace(/\s+/g," ").trim();
export const dateKey = d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
export const fromKey = v=>new Date(v+"T00:00:00");
export const midnight = d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
export const plusDays = (d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
export const weekBounds = d=>{const start=plusDays(d,-((d.getDay()+6)%7));return {start,end:plusDays(start,6)};};
export const dayLabel = d=>d.toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long"});
export const dayKeys=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const weekdays=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const words={cero:0,un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiuno:21,veintidos:22,veintitres:23,veinticuatro:24,veinticinco:25,veintiseis:26,veintisiete:27,veintiocho:28,veintinueve:29,treinta:30,"treinta y uno":31};
const numPattern="(?:\\d{1,2}|"+Object.keys(words).sort((a,b)=>b.length-a.length).join("|")+")";
const number=v=>Object.hasOwn(words,v)?words[v]:Number(v);
const valid=(y,m,d)=>{const x=new Date(y,m,d);return x.getFullYear()===y&&x.getMonth()===m&&x.getDate()===d?x:null;};
export function parseDate(raw,base=new Date(),anchor=null){
 const t=clean(raw).replace(/\bde la manana\b/g,""),today=midnight(base);
 const iso=t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);if(iso)return valid(+iso[1],+iso[2]-1,+iso[3]);
 if(/\bpasado manana\b/.test(t))return plusDays(today,2);
 if(/\bmanana\b/.test(t))return plusDays(today,1);
 if(/\bayer\b/.test(t))return plusDays(today,-1);
 if(/\bhoy\b/.test(t))return today;
 if(/\b(ese dia|ese mismo dia|entonces)\b/.test(t)&&anchor?.date)return fromKey(anchor.date);
 const named=t.match(new RegExp("\\b("+numPattern+")\\s+de\\s+("+months.join("|")+")(?:\\s+de\\s+(\\d{4}))?\\b"));
 if(named){const y=+(named[3]||today.getFullYear()),m=months.indexOf(named[2]),d=number(named[1]);let out=valid(y,m,d);if(out&&!named[3]&&out<today)out=valid(y+1,m,d);return out;}
 const numeric=t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/);
 if(numeric)return valid(+(numeric[3]||today.getFullYear()),+numeric[2]-1,+numeric[1]);
 const dayOnly=t.match(new RegExp("\\b(?:el dia|dia|el)\\s+("+numPattern+")\\b"));
 if(dayOnly&&!/\bde\b/.test(t.slice(dayOnly.index+dayOnly[0].length,dayOnly.index+dayOnly[0].length+5))){
  const d=number(dayOnly[1]),out=valid(today.getFullYear(),today.getMonth(),d);if(out&&out>=today)return out;
  const next=plusDays(new Date(today.getFullYear(),today.getMonth()+1,1),0);return valid(next.getFullYear(),next.getMonth(),d);
 }
 const wd=weekdays.findIndex(w=>new RegExp("\\b"+w+"\\b").test(t));
 if(wd>=0){
  if(/\b(semana que viene|proxima semana|semana proxima)\b/.test(t))return plusDays(weekBounds(plusDays(today,7)).start,(wd+6)%7);
  if(/\besta semana\b/.test(t))return plusDays(weekBounds(today).start,(wd+6)%7);
  if(anchor?.start&&anchor?.end&&/^(¿?y\b|el\b|para\b)/.test(t)){
   const start=fromKey(anchor.start),end=fromKey(anchor.end);for(let d=start;d<=end&&d<=plusDays(start,31);d=plusDays(d,1))if(d.getDay()===wd)return d;
  }
  const delta=(wd-today.getDay()+7)%7;return plusDays(today,delta||(/\bproxim[oa]\b/.test(t)?7:0));
 }
 return null;
}
export function parseRange(raw,base=new Date(),anchor=null){
 const t=norm(raw),today=midnight(base),date=parseDate(raw,today,anchor);
 if(date)return {start:date,end:date};
 if(/\b(semana que viene|proxima semana|semana proxima)\b/.test(t))return weekBounds(plusDays(today,7));
 if(/\b(esta semana|la semana|semanal)\b/.test(t))return weekBounds(today);
 if(/\b(este mes|mes actual|mensual|mes que viene|proximo mes)\b/.test(t)){
  const offset=/viene|proximo/.test(t)?1:0;return {start:new Date(today.getFullYear(),today.getMonth()+offset,1),end:new Date(today.getFullYear(),today.getMonth()+offset+1,0)};
 }
 const namedMonth=t.match(new RegExp("\\b("+months.join("|")+")(?:\\s+de\\s+(20\\d{2}))?\\b"));
 if(namedMonth){const year=Number(namedMonth[2]||today.getFullYear()),month=months.indexOf(namedMonth[1]);return {start:new Date(year,month,1),end:new Date(year,month+1,0)};}
 if(/\b(este ano|anual|en \d{4})\b/.test(t)){const year=Number(t.match(/\b(\d{4})\b/)?.[1]||today.getFullYear());return {start:new Date(year,0,1),end:new Date(year,11,31)};}
 return null;
}
export function parseTime(raw){
 const t=clean(raw);
 const direct=t.match(/\b(\d{1,2})[:.](\d{2})\b/);
 if(!direct && /\b\d{1,4}[/-]\d{1,2}\b/.test(t) && !/\ba las?\b/.test(t))return null;
 let hour,minute=0;
 if(direct){hour=+direct[1];minute=+direct[2];}
 else {
 const match=t.match(new RegExp("(?:\\ba las?\\s+|^\\s*)("+numPattern+")(?:\\s+y\\s+(media|cuarto)|\\s+menos\\s+cuarto)?(?:\\b|$)"));
 if(!match)return null;
 hour=number(match[1]);minute=match[2]==="media"?30:match[2]==="cuarto"?15:match[0].includes("menos cuarto")?45:0;
 if(match[0].includes("menos cuarto"))hour=(hour+23)%24;
 }
 if(/\b(de la tarde|de la noche|pm|p m)\b/.test(t)&&hour<12)hour+=12;
 if(/\b(de la manana|am|a m)\b/.test(t)&&hour===12)hour=0;
 return hour>=0&&hour<24&&minute>=0&&minute<60?`${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}`:null;
}
export function parseProducts(raw){
 const s=String(raw).replace(/(\d),(\d)/g,"$1.$2").replace(/^\s*(?:por favor\s+)?(?:añ[aá]de(?:me)?|anade(?:me)?|agrega(?:me)?|mete(?:me)?|apunta(?:me)?|incluye|pon(?:me)?|compra(?:me)?|necesito|quiero comprar)\s+/i,"").replace(/\s+por favor[.!?]*$/i,"").trim();
 return s.split(/[,;\n]+|\s+y\s+/i).map(x=>{
  let name=x.trim(), qty="1";
  const m=name.match(new RegExp("^("+numPattern+"|\\d+(?:[.,]\\d+)?)(?:\\s+(kilos?|kg|gramos?|g|litros?|l|unidades?|paquetes?|botes?|botellas?|docenas?))?(?:\\s+de)?\\s+(.+)$","i"));
  if(m){qty=String(Object.hasOwn(words,clean(m[1]))?words[clean(m[1])]:m[1])+(m[2]?" "+m[2]:"");name=m[3].trim();}
  return {name,qty};
 }).filter(x=>x.name);
}
export function intentOf(raw){
 const t=norm(raw),write=/\b(anade(?:me)?|agrega(?:me)?|mete(?:me)?|apunta(?:me)?|crea(?:me)?|programa|agenda|pon(?:me)?|incluye|quiero anadir|quiero comprar|compra(?:me)?)\b/.test(t)&&!/^(cuando|que|cuantos|cuantas|donde)\b/.test(t);
 if(write&&/\b(tarea|tareas|recordatorio)\b/.test(t))return "task_add";
 if(write&&/\b(menu|comida|cena|comer|cenar|cenamos|comemos)\b/.test(t)&&!/\b(lista|compra|ingredientes|mercadona)\b/.test(t))return "menu_add";
 if(write&&/\b(evento|cita|reunion|medico|dentista|cumpleanos|revision|consulta)\b/.test(t))return "event_add";
 if(write&&/\b(lista|compra|mercadona|carrefour|lidl|alcampo|dia|ingredientes|supermercado)\b/.test(t))return "shop_add";
 if(/\b(ingredientes|receta|recetas|cocinar|preparar|ideas de comida|ideas para comer|necesito para hacer|como hago|como hacer)\b/.test(t)&&!/\b(menu semanal guardado)\b/.test(t))return "recipe";
 if(/\b(festivos?|asuntos propios|vacaciones|dias libres|dias trabajados|dias de trabajo|cupos?)\b/.test(t)&&/\b(cuant[oa]s?|quedan|gastados|usados|resumen|tiene|lleva)\b/.test(t))return "quota";
 if(/\b(notas?|anotaciones)\b/.test(t))return "notes";
 if(/\b(libra|libran|librar|libre|libres|descansa|descanso|turnos?|trabaja|trabajan|trabajar|laboral|vacaciones|festivo|asuntos propios|horario)\b/.test(t))return "work";
 if(/\b(tareas?|pendientes de hacer|por hacer)\b/.test(t))return "tasks";
 if(/\b(listas?|compra|productos|mercadona|carrefour|lidl|alcampo|supermercado)\b/.test(t))return "shop_read";
 if(/\b(cena|cenar|cenamos|comida|comer|comemos|almuerzo|menu|menus|desayuno)\b/.test(t))return "menu";
 if(/\b(eventos?|citas?|agenda|reuniones?|cumpleanos)\b/.test(t))return "events";
 if(/\b(familia|miembros|perfiles|usuarios registrados)\b/.test(t))return "family";
 if(/\b(resumen|que tenemos|que hay|plan de)\b/.test(t))return "overview";
 if(write&&parseDate(raw))return "event_add";
 if(write)return "shop_add";
 return null;
}
