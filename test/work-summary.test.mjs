import test from "node:test";
import assert from "node:assert/strict";
import { classifyShift, summarizeWorkDays, validQuota } from "../js/work-summary.js";

const days = {
  "2026-01-05": {shifts:[{name:"festivo"},{name:"FESTIVOS"}]},
  "2026-02-01": {shifts:[{name:"festivos"}]},
  "2026-02-02": {shifts:[{name:"ASUNTOS PROPIOS"}]},
  "2026-02-03": {shifts:[{name:"Trabajo"},{name:"tarde"}]},
  "2026-02-04": {shifts:[{name:"libre"},{name:"mañana"}]},
  "2026-02-05": {note:"Una nota sin turno"},
  "2026-02-06": {shifts:[{name:"paro"}]},
  "2026-02-07": {shifts:[{name:"vacaciones"}]},
  "2025-02-04": {shifts:[{name:"festivo"}]},
  "not-a-date": {shifts:[{name:"festivo"}]}
};

test("los cupos usan los días una sola vez por categoría y por año", () => {
  const result=summarizeWorkDays(days,2026);
  assert.deepEqual(result.dates.holiday,["2026-01-05","2026-02-01"]);
  assert.deepEqual(result.dates.personal,["2026-02-02"]);
  assert.equal(result.dates.work.length,2);
  assert.equal(result.registered,7);
});
test("el mes excluye otros meses y años", () => {
  const result=summarizeWorkDays(days,2026,2);
  assert.deepEqual(result.dates.holiday,["2026-02-01"]);
  assert.equal(result.dates.free.length,1);
  assert.equal(result.dates.vacation.length,1);
  assert.equal(result.dates.unemployed.length,1);
});
test("editar y eliminar una jornada modifica el consumo del cupo", () => {
  const copy=structuredClone(days);
  delete copy["2026-02-01"];
  copy["2026-01-05"].shifts=[{name:"asunto propio"}];
  const result=summarizeWorkDays(copy,2026);
  assert.equal(result.dates.holiday.length,0);
  assert.equal(result.dates.personal.length,2);
});
test("los cupos sin configurar no se confunden con cero", () => {
  assert.equal(validQuota(null),null);
  assert.equal(validQuota("10"),null);
  assert.equal(validQuota(-1),null);
  assert.equal(validQuota(367),null);
  assert.equal(validQuota(0),0);
  assert.equal(validQuota(10),10);
});
test("se reconocen variantes de nombre y los personalizados cuentan como trabajo", () => {
  assert.equal(classifyShift("  FÉSTIVOS  "),"holiday");
  assert.equal(classifyShift("ASUNTO  PROPIO"),"personal");
  assert.equal(classifyShift("Mañana"),"work");
  assert.equal(classifyShift(""),null);
});
