import test from "node:test";
import assert from "node:assert/strict";
import { dateKey, parseDate, parseRange, parseTime, parseProducts, intentOf } from "../js/voice-language.js";
const now=new Date(2026,11,23,12);
test("rutas de voz y preguntas en español",()=>{
 for(const [text,intent] of [
 ["¿Qué día libra Javi la semana que viene?","work"],["¿Cuántos festivos me quedan?","quota"],["¿Qué tenemos mañana?","overview"],["añade leche y huevos a Mercadona","shop_add"],["apunta una cita el lunes a las cinco","event_add"],["pon lasaña para cenar mañana","menu_add"],["¿Qué necesito para hacer una tortilla?","recipe"],["¿Qué tareas tenemos pendientes?","tasks"],["añade una tarea de limpiar el garaje","task_add"],["¿Qué notas tiene Javi?","notes"]])assert.equal(intentOf(text),intent,text);
});
test("fechas naturales, semanas entre años y contexto",()=>{
 assert.equal(dateKey(parseDate("mañana",now)),"2026-12-24");
 assert.equal(dateKey(parseRange("la semana que viene",now).start),"2026-12-28");
 assert.equal(dateKey(parseRange("la semana que viene",now).end),"2027-01-03");
 assert.equal(dateKey(parseDate("el viernes de la semana que viene",now)),"2027-01-01");
 assert.equal(dateKey(parseDate("y el viernes",now,{start:"2027-01-04",end:"2027-01-10"})),"2027-01-08");
 assert.equal(parseDate("31/02",now),null);
});
test("hora hablada y fechas numéricas no son horas",()=>{
 assert.equal(parseTime("a las cinco de la tarde"),"17:00");assert.equal(parseTime("a las siete y media de la mañana"),"07:30");assert.equal(parseTime("a las 17:45"),"17:45");assert.equal(parseTime("23/12"),null);
});
test("varios productos y cantidades",()=>{
 assert.deepEqual(parseProducts("añade dos litros de leche y seis huevos"),[{name:"leche",qty:"2 litros"},{name:"huevos",qty:"6"}]);
 assert.deepEqual(parseProducts("añade 1,5 kg de patatas"),[{name:"patatas",qty:"1.5 kg"}]);
});
