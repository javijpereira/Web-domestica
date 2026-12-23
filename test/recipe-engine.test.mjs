import test from "node:test";
import assert from "node:assert/strict";
import { recipes, analyzeMeal, uniqueIngredients, findLocalRecipes, searchMealDB, mealDetails } from "../js/recipe-engine.js";
test("menús predefinidos y platos habituales se reconocen",()=>{
 for(const dish of ["Pollo al horno con verduras","Salmón al horno con ensalada","Pasta con tomate","Macarrones boloñesa","Gambas al ajillo con ensalada","Lentejas","Hamburguesa casera"]){
   assert.ok(analyzeMeal(dish).ingredients.length>=3,dish);
 }
 assert.ok(recipes.length>100);
});
test("variantes, ingredientes explícitos y platos ambiguos",()=>{
 assert.ok(analyzeMeal("TORTILLA DE PATATAS").ingredients.includes("huevo"));
 assert.ok(analyzeMeal("Merluza a la plancha con patatas").ingredients.includes("patata"));
 assert.equal(analyzeMeal("Merluza a la plancha con patatas").uncertain,true);
 assert.deepEqual(analyzeMeal("cena ligera").ingredients,[]);
 assert.deepEqual(uniqueIngredients(["huevos","huevo","patata","Patatas","Aceite de oliva","aceite"]),["huevo","patata","Aceite de oliva"]);
 assert.equal(findLocalRecipes("tortilla de patatas")[0].name,"Tortilla de patatas");
});
test("los ingredientes exactos de una ficha prevalecen únicamente para el mismo plato",()=>{
 const record={name:"Chicken pie",ingredients:["pollo","harina"],source:"TheMealDB"};
 assert.deepEqual(analyzeMeal("Chicken pie",record).ingredients,["pollo","harina"]);
 assert.deepEqual(analyzeMeal("cena ligera",record).ingredients,[]);
});
test("búsqueda online combina nombre y filtro de ingredientes y elimina duplicados",async()=>{
 const calls=[];const mock=async url=>{
  calls.push(url);
  if(url.includes("filter.php"))return {ok:true,json:async()=>({meals:[{idMeal:"1",strMeal:"Chicken Pie"},{idMeal:"2",strMeal:"Chicken Soup"}]})};
  if(url.includes("lookup.php"))return {ok:true,json:async()=>({meals:[{idMeal:"2",strMeal:"Chicken Soup",strIngredient1:"Chicken",strIngredient2:"Potatoes"}]})};
  return {ok:true,json:async()=>({meals:[{idMeal:"1",strMeal:"Chicken Pie",strIngredient1:"Chicken",strIngredient2:"Olive oil"}]})};
 };
 const result=await searchMealDB("pollo, patatas",mock);
 assert.equal(result.recipes.length,2);
 assert.ok(calls.some(url=>url.includes("filter.php?i=chicken")));
 assert.deepEqual(result.recipes.find(r=>r.id==="1").ingredients,["pollo","aceite de oliva"]);
 assert.deepEqual((await mealDetails(result.recipes.find(r=>r.id==="2"),mock)).ingredients,["pollo","patata"]);
});
test("fallas parciales no eliminan resultados de las otras consultas",async()=>{
 const result=await searchMealDB("pollo",async url=>url.includes("filter")?{ok:false,status:500}:{ok:true,json:async()=>({meals:[{idMeal:"1",strMeal:"Chicken"}]})});
 assert.equal(result.recipes.length,1);assert.ok(result.failures>0);
});
