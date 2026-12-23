console.log("Menu semanal iniciado");

import { recipes, normalize, ingredientKey, uniqueIngredients, analyzeMeal, findLocalRecipes, searchMealDB, mealDetails, fetchJSON, translateQuery, translateIngredient, lookupExactMeal } from "./recipe-engine.js?v=2.8";
import { db, auth } from "../firebase.js";
import { doc, setDoc, getDoc, collection, addDoc, getDocs, query, where, serverTimestamp, writeBatch }
from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// Comprueba que la cuenta autenticada pertenece realmente al hogar activo.
// La protección definitiva debe estar también en las reglas de Firestore.
async function isCurrentUserHouseholdMember(householdId) {
  const user = auth.currentUser;
  if (!user || !householdId) return false;
  const householdSnap = await getDoc(doc(db, "households", householdId));
  return householdSnap.exists() &&
    householdSnap.data()?.members?.[user.uid] === true;
}


// ======================================================
// VARIABLES MODAL
// ======================================================

let mealDetailsBySlot = {};
let menuReady = false;
let currentMealDay = null;
let currentMealType = null;

const mealModal = document.getElementById("mealModal");
const mealInput = document.getElementById("mealInput");

const days = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday"
];



function iconForMeal(name, type) {
  const t = String(name || "").toLocaleLowerCase("es-ES");
  if (/ensalada|gazpacho|salmorejo|verdura|espinaca|tomate|aguacate/.test(t)) return "🥗";
  if (/pasta|espagueti|macarr|lasaña|fideo/.test(t)) return "🍝";
  if (/arroz|paella|risotto/.test(t)) return "🍚";
  if (/pollo|pavo|alitas/.test(t)) return "🍗";
  if (/ternera|cerdo|carne|alb[oó]ndiga|hamburguesa|chorizo/.test(t)) return "🥩";
  if (/pescado|merluza|salm[oó]n|bacalao|at[uú]n|gamba|marisco|pulpo|lubina|dorada/.test(t)) return "🐟";
  if (/lenteja|garbanzo|jud[ií]a|potaje|cocido/.test(t)) return "🥘";
  if (/pizza|empanada/.test(t)) return "🍕";
  if (/tortilla|huevo|revuelto/.test(t)) return "🍳";
  if (/sopa|crema|pur[eé]/.test(t)) return "🥣";
  if (/bocadillo|s[aá]ndwich|tosta|tostada/.test(t)) return "🥪";
  if (/fruta|yogur|postre|bizcocho|flan/.test(t)) return "🍓";
  return type === "lunch" ? "🍲" : "🥙";
}
function refreshMealIcons() {
  document.querySelectorAll(".editable-meal").forEach(meal => {
    const icon = meal.querySelector(".meal-icon");
    const value = meal.querySelector("span:not(.meal-icon)")?.textContent || "";
    if (icon) icon.textContent = iconForMeal(value, meal.dataset.type);
  });
}

// ======================================================
// EDITAR COMIDA / CENA
// ======================================================

document.querySelectorAll(".editable-meal").forEach(meal => {

  meal.addEventListener("click", () => {

    currentMealDay = meal.dataset.day;
    currentMealType = meal.dataset.type;

    mealInput.value = meal.querySelector("span").textContent;

    mealModal.classList.remove("hidden");

  });

});

document.getElementById("closeMealModal").onclick = () => {

  mealModal.classList.add("hidden");

};

document.getElementById("saveMealBtn").onclick = async () => {

  if (!menuReady) return;
  const mealText = mealInput.value;

  const mealDiv = document.querySelector(
    `.editable-meal[data-day="${currentMealDay}"][data-type="${currentMealType}"] span`
  );

  if (!mealDiv) return;
  const previousText = mealDiv.textContent;
  mealDiv.textContent = mealText;

  try {
    await saveMenuToFirebase();
    mealModal.classList.add("hidden");
    refreshMealIcons();
  } catch (error) {
    mealDiv.textContent = previousText;
    console.error("No se pudo guardar el menú:", error);
    alert("No se ha podido guardar el menú. Comprueba que perteneces a este hogar y que tienes conexión.");
  }

};


// ======================================================
// CALENDARIO SEMANAL
// ======================================================

let currentWeekStart = getStartOfWeek(new Date());

function getStartOfWeek(date){

  const d = new Date(date);
  const day = d.getDay() || 7;

  if(day !== 1){
    d.setHours(-24 * (day - 1));
  }

  return d;

}

function getWeekId(){
  const d = new Date(currentWeekStart);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;

}

function formatDate(date){

  return date.toLocaleDateString("es-ES",{
    day:"numeric",
    month:"short"
  });

}

function updateWeekHeader(){

  const start = new Date(currentWeekStart);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  document.getElementById("weekRange").textContent =
  `${formatDate(start)} - ${formatDate(end)}`;

  updateDayNumbers(start);

}

function updateDayNumbers(start){

  const daysDiv = document.querySelectorAll(".menu-day");

  daysDiv.forEach((dayDiv,index)=>{

    const d = new Date(start);
    d.setDate(start.getDate() + index);

    const dayName = d.toLocaleDateString("es-ES",{weekday:"long"});
    const dayNumber = d.getDate();

    dayDiv.querySelector("h3").textContent =
    `${dayName.charAt(0).toUpperCase()+dayName.slice(1)} ${dayNumber}`;

  });

}

document.getElementById("prevWeekBtn").onclick = () => {

  currentWeekStart.setDate(currentWeekStart.getDate() - 7);
  updateWeekHeader();
  loadMenuFromFirebase();

};

document.getElementById("nextWeekBtn").onclick = () => {

  currentWeekStart.setDate(currentWeekStart.getDate() + 7);
  updateWeekHeader();
  loadMenuFromFirebase();

};

updateWeekHeader();



// ======================================================
// GUARDAR MENU EN FIREBASE
// ======================================================



async function saveMenuToFirebase(){

  const householdId = window.currentHouseholdId;
  const weekId = getWeekId();
  if (!menuReady || !householdId || !(await isCurrentUserHouseholdMember(householdId)) || householdId!==window.currentHouseholdId || weekId!==getWeekId()) {
    throw new Error("La cuenta actual no pertenece al hogar activo.");
  }

  const data = {};
  const recipeDetails = {};

  days.forEach(day => {

    const lunch = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="lunch"] span`
    )?.textContent || "";

    const dinner = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="dinner"] span`
    )?.textContent || "";

    data[day] = { lunch, dinner };
    for (const [type,value] of [["lunch",lunch],["dinner",dinner]]) {
      const key=day+"_"+type, record=mealDetailsBySlot[key];
      if(record && normalize(record.name)===normalize(value)) recipeDetails[key]=record;
    }

  });

  await setDoc(
    doc(db, "households", householdId, "menus", weekId),
    {...data, recipeDetails}
  );
  window.dispatchEvent(new CustomEvent("micasa:menu-updated"));

}


// ======================================================
// CARGAR MENU DESDE FIREBASE
// ======================================================

let menuLoadSequence = 0;

async function loadMenuFromFirebase(householdId = window.currentHouseholdId){

  // No consultar ni limpiar nada hasta que la autenticación haya identificado el hogar.
  const requestSequence=++menuLoadSequence, weekId=getWeekId();
  menuReady = false;
  mealDetailsBySlot = {};
  if (!householdId || !(await isCurrentUserHouseholdMember(householdId))) {
    if(requestSequence===menuLoadSequence)clearMenu();
    console.warn("No se carga el menú: el usuario no pertenece al hogar.");
    return;
  }

  if(requestSequence!==menuLoadSequence||householdId!==window.currentHouseholdId||weekId!==getWeekId())return;
  clearMenu();

  // Cada hogar tiene su propio documento semanal; no se leen los antiguos
  // documentos globales de "menus", que mezclaban los datos de todas las familias.
  const menuRef = doc(db, "households", householdId, "menus", weekId);
  const snap = await getDoc(menuRef);

  // Ignorar respuestas antiguas si se ha cambiado de hogar o de semana durante la carga.
  if (requestSequence !== menuLoadSequence || householdId !== window.currentHouseholdId || weekId !== getWeekId()) return;

  menuReady = true;
  if(!snap.exists()) { refreshMealIcons(); return; }

  const data = snap.data();
  mealDetailsBySlot = data.recipeDetails || {};

  // 👇 Recorremos SIEMPRE los 7 días
  days.forEach(day => {

    const lunch = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="lunch"] span`
    );

    const dinner = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="dinner"] span`
    );

    if(lunch) lunch.textContent = data[day]?.lunch || "";
    if(dinner) dinner.textContent = data[day]?.dinner || "";

  });
  refreshMealIcons();

}

// ======================================================
// GENERADOR DE MENUS
// ======================================================

const weeklyMenus = {

  rapido: [
    {comida:"Pasta con tomate", cena:"Tortilla francesa"},
    {comida:"Arroz con pollo", cena:"Ensalada mixta"},
    {comida:"Lentejas", cena:"Sandwich vegetal"},
    {comida:"Pollo al horno", cena:"Crema de calabacín"},
    {comida:"Hamburguesa casera", cena:"Ensalada de atún"},
    {comida:"Pizza casera", cena:"Revuelto de champiñones"},
    {comida:"Paella", cena:"Cena ligera"}
  ]

};


// ======================================================
// MENÚ SEMANAL SALUDABLE
// ======================================================

weeklyMenus.saludable = [
  { comida:"Pollo al horno con verduras", cena:"Salmón al horno con ensalada" },
  { comida:"Arroz con marisco", cena:"Filete de ternera a la plancha con verduras" },
  { comida:"Pechuga de pollo a la plancha con patata cocida", cena:"Merluza al vapor con ensalada" },
  { comida:"Lentejas con verduras y chorizo", cena:"Pollo a la plancha con ensalada mixta" },
  { comida:"Espaguetis integrales con boloñesa de carne", cena:"Sopa de pescado con pan integral" },
  { comida:"Paella de pollo y verduras", cena:"Gambas al ajillo con ensalada" },
  { comida:"Albóndigas en salsa de tomate con arroz", cena:"Lubina al horno con verduras" }
];

document.getElementById("menuSaludable").addEventListener("click", () => {
  generateMenu("saludable");
});


// ======================================================
// APLICAR MENU AUTOMATICO
// ======================================================

window.generateMenu = function(type){

  if (!menuReady) return;
  const menu = weeklyMenus[type];
  if(!menu) return;

  menu.forEach((dayMenu,index)=>{

    const day = days[index];

    const comida = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="lunch"] span`
    );

    const cena = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="dinner"] span`
    );

    if(comida) comida.textContent = dayMenu.comida;
    if(cena) cena.textContent = dayMenu.cena;

  });

  refreshMealIcons();
  saveMenuToFirebase();

};


// ======================================================
// BOTONES IDEAS MENU
// ======================================================

document.getElementById("menuRapido").addEventListener("click", () => {
  generateMenu("rapido");
});


// ======================================================
// MENU ALEATORIO
// ======================================================

const recipePool = [

{comida:"Lentejas", cena:"Tortilla francesa"},
{comida:"Arroz con pollo", cena:"Ensalada mixta"},
{comida:"Macarrones boloñesa", cena:"Sandwich vegetal"},
{comida:"Pollo al horno", cena:"Crema de calabacín"},
{comida:"Hamburguesa casera", cena:"Ensalada de atún"},
{comida:"Pizza casera", cena:"Revuelto de champiñones"},
{comida:"Paella", cena:"Cena ligera"},
{comida:"Garbanzos con espinacas", cena:"Tosta de aguacate"},
{comida:"Albóndigas con arroz", cena:"Ensalada de pollo"},
{comida:"Pasta pesto", cena:"Tortilla de calabacín"}

];

function generateRandomMenu(){
if (!menuReady) return;

recipePool.sort(() => Math.random() - 0.5);

recipePool.slice(0,7).forEach((dayMenu,index)=>{

const day = days[index];

const comida = document.querySelector(
`.editable-meal[data-day="${day}"][data-type="lunch"] span`
);

const cena = document.querySelector(
`.editable-meal[data-day="${day}"][data-type="dinner"] span`
);

if(comida) comida.textContent = dayMenu.comida;
if(cena) cena.textContent = dayMenu.cena;

});

refreshMealIcons();
saveMenuToFirebase();

}

document.getElementById("randomMenuBtn")
.addEventListener("click",generateRandomMenu);

// ======================================================
// QUE PUEDO COCINAR CON LO QUE TENGO
// ======================================================




// ======================================================
// CONECTAR MENU SEMANAL CON LISTA DE LA COMPRA
// ======================================================
const menuShoppingSelect = document.getElementById("menuShoppingListSelect");
const menuShoppingButton = document.getElementById("generateMenuShoppingBtn");
const menuShoppingFeedback = document.getElementById("menuShoppingFeedback");

async function loadMenuShoppingLists(householdId) {
  if (!menuShoppingSelect || !householdId) return;
  menuShoppingSelect.innerHTML = '<option value="">Selecciona una lista</option>';
  const listsSnap = await getDocs(query(collection(window.db, "shoppingLists"), where("householdId", "==", householdId)));
  listsSnap.forEach(listDoc => {
    if(listDoc.data().archived===true)return;
    const option = document.createElement("option");
    option.value = listDoc.id;
    option.textContent = listDoc.data().name || "Lista de la compra";
    menuShoppingSelect.appendChild(option);
  });
}

window.addEventListener("micasa:household-ready", event => {
  loadMenuShoppingLists(event.detail?.householdId || window.currentHouseholdId).catch(console.error);
});
window.addEventListener("micasa:shopping-lists-updated", () => {
  loadMenuShoppingLists(window.currentHouseholdId).catch(console.error);
});

const reviewModal=document.getElementById("menuIngredientsModal");
const reviewList=document.getElementById("ingredientReviewList");
const reviewStatus=document.getElementById("ingredientReviewStatus");
const confirmIngredients=document.getElementById("confirmMenuIngredients");
let reviewContext=null;
const lookupButton=document.getElementById("lookupMissingIngredients");
function renderIngredientReview(meals,oldChecks=new Map()){
 const items=uniqueIngredients(meals.flatMap(r=>r.ingredients));
 reviewList.replaceChildren();
 for(const name of items){const label=document.createElement("label"),input=document.createElement("input"),span=document.createElement("span");input.type="checkbox";input.checked=oldChecks.get(ingredientKey(name))??true;input.value=name;span.textContent=name;label.append(input,span);reviewList.append(label);}
 const uncertain=meals.filter(r=>r.uncertain).map(r=>r.name);
 document.getElementById("ingredientReviewSummary").textContent=`${items.length} ingredientes de ${meals.length} platos. Revisa las cantidades y desmarca lo que ya tienes.`+(uncertain.length?" Comprueba estos platos (análisis orientativo o no identificado): "+[...new Set(uncertain)].join("; ")+".":"");
 lookupButton.classList.toggle("hidden",!uncertain.length);
}
lookupButton.onclick=async()=>{
 const ctx=reviewContext;
 if(!ctx)return;
 lookupButton.disabled=true;confirmIngredients.disabled=true;reviewStatus.textContent="Buscando fichas exactas en TheMealDB…";
 const checks=new Map([...reviewList.querySelectorAll("input")].map(el=>[ingredientKey(el.value),el.checked]));
 let count=0;
 try{
  const candidates=[...new Set(ctx.meals.filter(r=>r.uncertain).map(r=>r.name))];
  for(let i=0;i<candidates.length;i+=3){
   const results=await Promise.all(candidates.slice(i,i+3).map(name=>lookupExactMeal(name).catch(()=>null)));
   if(ctx!==reviewContext||ctx.householdId!==window.currentHouseholdId)return;
   for(const recipe of results.filter(Boolean)){
    count++;
    ctx.meals=ctx.meals.map(r=>normalize(r.name)===normalize(recipe.name)?{...recipe,uncertain:false}:r);
   }
  }
  renderIngredientReview(ctx.meals,checks);
  reviewStatus.textContent=count?`He recuperado ${count} fichas exactas. Revisa los ingredientes.`:"No se encontraron fichas exactas de los platos restantes. Añade manualmente lo que falte.";
 }finally{lookupButton.disabled=false;confirmIngredients.disabled=false;}
};

function closeReview(){if(confirmIngredients.disabled)return;reviewModal.classList.add("hidden");reviewContext=null;}
document.getElementById("closeMenuIngredients").onclick=closeReview;
window.addEventListener("micasa:household-cleared",()=>{reviewContext=null;reviewModal.classList.add("hidden");++menuLoadSequence;mealDetailsBySlot={};menuReady=false;clearMenu();});
menuShoppingButton?.addEventListener("click", async () => {
  const householdId = window.currentHouseholdId, listId=menuShoppingSelect.value, week=getWeekId();
  if (!householdId || !listId || !menuReady) {
    menuShoppingFeedback.textContent = !menuReady?"Espera a que se cargue el menú.":"Selecciona primero una lista de la compra.";
    menuShoppingFeedback.classList.remove("hidden");return;
  }
  const meals=Array.from(document.querySelectorAll(".editable-meal")).map(el=>{
    const key=el.dataset.day+"_"+el.dataset.type;
    return analyzeMeal(el.querySelector("span").textContent,mealDetailsBySlot[key]);
  }).filter(r=>r.name.trim());
  if(!meals.length){menuShoppingFeedback.textContent="No hay platos en esta semana.";menuShoppingFeedback.classList.remove("hidden");return;}
  reviewContext={householdId,listId,week,userId:auth.currentUser?.uid,meals};
  renderIngredientReview(meals);
  document.getElementById("extraMenuIngredients").value="";
  reviewStatus.textContent="";
  reviewModal.classList.remove("hidden");
  reviewModal.querySelector(".modal-card").scrollTop=0;
});
confirmIngredients.onclick=async()=>{
  const ctx=reviewContext;
  if(!ctx||ctx.householdId!==window.currentHouseholdId||ctx.week!==getWeekId()||ctx.userId!==auth.currentUser?.uid){closeReview();return;}
  const values=uniqueIngredients([...reviewList.querySelectorAll("input:checked")].map(x=>x.value).concat(document.getElementById("extraMenuIngredients").value.split(/[,;\n]+/)));
  if(!values.length){reviewStatus.textContent="Selecciona o escribe algún ingrediente.";return;}
  confirmIngredients.disabled=true;reviewStatus.textContent="Guardando ingredientes…";
  try{
    const list=await getDoc(doc(db,"shoppingLists",ctx.listId));
    if(!list.exists()||list.data().archived===true||list.data().householdId!==ctx.householdId||!await isCurrentUserHouseholdMember(ctx.householdId))throw Error("Lista no disponible");
    const ref=collection(db,"shoppingLists",ctx.listId,"products");
    const existing=new Set((await getDocs(ref)).docs.filter(d=>!d.data().completed).map(d=>ingredientKey(d.data().name)));
    if(ctx!==reviewContext||ctx.householdId!==window.currentHouseholdId||ctx.userId!==auth.currentUser?.uid)throw Error("Sesión modificada");
    const pending=values.filter(x=>!existing.has(ingredientKey(x)));
    if(pending.length>450)throw Error("Demasiados ingredientes");
    if(pending.length){const batch=writeBatch(db);for(const name of pending)batch.set(doc(ref),{name,qty:"1",price:0,completed:false,source:"weekly-menu",createdAt:serverTimestamp()});await batch.commit();}
    menuShoppingFeedback.textContent=`${pending.length} ingredientes añadidos; ${values.length-pending.length} ya estaban pendientes. Ajusta las cantidades según las raciones.`;
    menuShoppingFeedback.classList.remove("hidden");reviewModal.classList.add("hidden");reviewContext=null;
    window.dispatchEvent(new CustomEvent("micasa:shopping-updated"));
  }catch(error){console.error(error);reviewStatus.textContent="No se ha podido guardar. Comprueba los permisos y la conexión.";}
  finally{confirmIngredients.disabled=false;}
};

// ======================================================
// BUSCAR RECETAS
// ======================================================

const resultsContainer=document.getElementById("recipeResults");
let recipeSearchVersion=0, recipePickVersion=0;
function addWebLink(input) {
 const link=document.createElement("a");link.className="recipe-web-link";link.target="_blank";link.rel="noopener noreferrer";link.textContent="Ver más recetas en la web";
 link.href="https://www.google.com/search?q="+encodeURIComponent("receta "+input+" ingredientes");
 resultsContainer.append(link);
}
function showRecipes(list, message="", input="", loadMore=null) {
 resultsContainer.replaceChildren();
 if(message||!list.length){const p=document.createElement("p");p.className="recipe-ingredient-preview";p.textContent=message||"No se encontraron recetas.";resultsContainer.append(p);}
 for(const recipe of list){
  const button=document.createElement("button");button.type="button";button.className="recipe-result";
  const name=document.createElement("strong"), subtitle=document.createElement("small");
  name.textContent=recipe.name;
  subtitle.textContent=[recipe.source||"MiCasa",recipe.area,recipe.category,recipe.matches?recipe.matches+" coincidencias":""].filter(Boolean).join(" · ");
  button.append(name,subtitle);
  if(recipe.ingredients?.length){const ingredients=document.createElement("small");ingredients.textContent=recipe.ingredients.join(", ");button.append(ingredients);}
  button.addEventListener("click",async()=>{
    const version=++recipePickVersion;
    if(recipe.ingredients?.length){showRecipePicker(recipe);return;}
    button.disabled=true;subtitle.textContent="Cargando ingredientes…";
    try{
      const detail=recipe.source==="TheMealDB"?await mealDetails(recipe):await spoonDetails(recipe);
      if(version===recipePickVersion&&!document.getElementById("recipeModal").classList.contains("hidden"))showRecipePicker(detail);
    }catch(error){subtitle.textContent="No se han podido consultar los ingredientes. Toca para reintentar.";}
    finally{button.disabled=false;}
  });
  resultsContainer.append(button);
 }
 if(loadMore){const more=document.createElement("button");more.type="button";more.textContent="Cargar más resultados";more.onclick=()=>loadMore(more);resultsContainer.append(more);}
 if(input)addWebLink(input);
}
window.findRecipes=function(){
 const input=document.getElementById("ingredientInput").value.trim();
 ++recipeSearchVersion;++recipePickVersion;
 showRecipes(input?findLocalRecipes(input):[],input?"":"Escribe un plato o ingrediente.",input);
};

// ======================================================
// MODAL SELECCIONAR DIA
// ======================================================

let selectedRecipe = null;

function showRecipePicker(recipe){

  selectedRecipe = recipe;

  document.getElementById("selectedRecipeName").textContent = recipe.name;
  document.getElementById("selectedRecipeIngredients").textContent = recipe.ingredients?.length ? "Ingredientes: "+recipe.ingredients.join(", ") : "No se dispone de ingredientes.";

  document
  .getElementById("recipePickerModal")
  .classList
  .remove("hidden");

}


document.getElementById("closePickerBtn").onclick = () => {

  document
  .getElementById("recipePickerModal")
  .classList
  .add("hidden");

};


// ======================================================
// ASIGNAR RECETA AL MENU SEMANAL
// ======================================================

document.getElementById("assignRecipeBtn").onclick = async () => {
  if(!menuReady||!selectedRecipe)return;
  const day=document.getElementById("pickerDay").value, type=document.getElementById("pickerType").value;
  const mealDiv=document.querySelector(`.editable-meal[data-day="${day}"][data-type="${type}"] span`);
  if(!mealDiv)return;
  const button=document.getElementById("assignRecipeBtn"), previous=mealDiv.textContent,key=day+"_"+type, previousDetail=mealDetailsBySlot[key];
  button.disabled=true;mealDiv.textContent=selectedRecipe.name;
  mealDetailsBySlot[key]={name:selectedRecipe.name,ingredients:uniqueIngredients(selectedRecipe.ingredients||[]),source:selectedRecipe.source||"MiCasa"};
  try{await saveMenuToFirebase();refreshMealIcons();document.getElementById("recipePickerModal").classList.add("hidden");document.getElementById("recipeModal").classList.add("hidden");selectedRecipe=null;}
  catch(error){mealDiv.textContent=previous;if(previousDetail)mealDetailsBySlot[key]=previousDetail;else delete mealDetailsBySlot[key];alert("No se pudo guardar la receta. Inténtalo de nuevo.");}
  finally{button.disabled=false;}
};

// ======================================================
// BOTON BUSCAR
// ======================================================

document
.getElementById("searchRecipesBtn")
.addEventListener("click", findRecipes);



//BORRAR MENU AL CAMBIAR DE SEMANA

function clearMenu(){

  days.forEach(day => {

    const lunch = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="lunch"] span`
    );

    const dinner = document.querySelector(
      `.editable-meal[data-day="${day}"][data-type="dinner"] span`
    );

    if(lunch) lunch.textContent = "";
    if(dinner) dinner.textContent = "";

  });

}

// Fuentes online: búsqueda por nombre, ingredientes y traducciones en TheMealDB.
// La opción avanzada mantiene la integración Spoonacular que ya existía.
const SPOONACULAR_KEY = "80e33c256a29444683a0d97c9a92b5f9";
async function searchOnlineRecipes(){
 const input=document.getElementById("ingredientInput").value.trim(), version=++recipeSearchVersion;
 ++recipePickVersion;
 if(!input){showRecipes([],"Escribe un ingrediente o plato.");return;}
 resultsContainer.textContent="Buscando por nombre e ingredientes…";
 try {
  const result=await searchMealDB(input);
  if(version!==recipeSearchVersion)return;
  const message=`${result.recipes.length} recetas de TheMealDB`+(result.failures?". Algunas consultas no respondieron.":"." );
  showRecipes(result.recipes,message,input);
 }catch(error){if(version===recipeSearchVersion)showRecipes([],"No se pudo conectar. Puedes probar las recetas de MiCasa o buscar en la web.",input);}
}
async function spoonDetails(recipe){
 const data=await fetchJSON("https://api.spoonacular.com/recipes/"+encodeURIComponent(recipe.id)+"/information?apiKey="+encodeURIComponent(SPOONACULAR_KEY));
 return {...recipe,ingredients:uniqueIngredients((data.extendedIngredients||[]).map(i=>translateIngredient(i.name||i.originalName||"")))};
}
async function searchSpoonacularRecipes(){
 const input=document.getElementById("ingredientInput").value.trim(), version=++recipeSearchVersion;
 ++recipePickVersion;
 if(!input){showRecipes([],"Escribe un ingrediente o plato.");return;}
 resultsContainer.textContent="Consultando la búsqueda avanzada…";
 let list=[], offset=0;
 const page=async()=>{
  try{
   const url=new URL("https://api.spoonacular.com/recipes/complexSearch");
   url.search=new URLSearchParams({query:translateQuery(input),number:"50",offset:String(offset),apiKey:SPOONACULAR_KEY});
   const data=await fetchJSON(url.href);
   if(version!==recipeSearchVersion)return;
   const known=new Set(list.map(r=>r.id));
   for(const r of data.results||[]){if(!known.has(String(r.id)))list.push({id:String(r.id),name:r.title,source:"Spoonacular",ingredients:[]});}
   offset+=(data.results||[]).length;
   const more=offset<(data.totalResults||0)&&(data.results||[]).length>0;
   showRecipes(list,`${list.length} de ${data.totalResults??list.length} recetas de Spoonacular.`,input,more?async btn=>{btn.disabled=true;await page();}:null);
  }catch(error){if(version===recipeSearchVersion)showRecipes(list,"La búsqueda avanzada no está disponible (conexión, clave o cuota). Prueba Buscar online.",input);}
 };
 await page();
}
document.getElementById("searchOnlineRecipesBtn").addEventListener("click",searchOnlineRecipes);
document.getElementById("searchSpoonacularBtn").addEventListener("click",searchSpoonacularRecipes);
document.getElementById("ingredientInput").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();searchOnlineRecipes();}});

//CONSEJOS

// ======================================================
// ======================================================
// CONSEJOS SALUDABLES DIARIOS
// ======================================================

const dailyTips = [
"💧 Recuerda beber al menos 1,5 litros de agua al día.",
"🥦 Incluye verduras en al menos dos comidas principales.",
"🍳 Evita saltarte el desayuno, es la comida más importante del día.",
"🐟 Se recomienda comer pescado al menos 2 veces por semana.",
"🍝 Alterna el arroz y la pasta durante la semana para equilibrar hidratos.",
"🍎 Incluye fruta fresca como postre o tentempié diario.",
"🚫 Limita el consumo de alimentos ultraprocesados y azúcares añadidos.",
"🔥 Cocina al horno, plancha o vapor en lugar de fritos.",
"🥗 Intenta que la mitad de tu plato sean verduras u hortalizas.",
"🍗 Consume carne magra y alterna con pescado o legumbres.",
"😌 Mastica despacio y disfruta de tus comidas, ayuda a la digestión.",
"🍽 Haz 5 comidas al día para mantener el metabolismo activo.",
"🥤 Evita refrescos azucarados, elige agua o infusiones.",
"🥜 Incluye frutos secos como snack saludable en cantidad moderada.",
"🧂 Reduce la sal y utiliza especias para dar sabor."
];

// ======================================================
// MOSTRAR CONSEJO SEGÚN EL DIA
// ======================================================

function showDailyTip() {
  const tipElement = document.getElementById("dailyTip");
  if (!tipElement) return;

  const randomIndex = Math.floor(Math.random() * dailyTips.length);
  tipElement.textContent = dailyTips[randomIndex];
}


document.addEventListener("DOMContentLoaded", () => {
  const menuScreen = document.getElementById("menuScreen");
  const overlay = document.getElementById("dailyTipOverlay");
  const enterBtn = document.getElementById("enterMenuBtn");
  const menuContent = document.getElementById("menuContent");

  // Detecta cuando se abre el menú
  const observer = new MutationObserver(() => {
    if (!menuScreen.classList.contains("hidden")) {
      showDailyTip();
      overlay.classList.remove("hidden");
      menuContent.classList.add("hidden");
    }
  });

  observer.observe(menuScreen, { attributes: true });

  // Botón para acceder al menú
  enterBtn.addEventListener("click", () => {
    overlay.classList.add("hidden");
    menuContent.classList.remove("hidden");
  });
});




// ======================================================
// GENERAR MENU INICIAL
// ======================================================



// ======================================================
console.log("JS cargado");

document.addEventListener("click", function(e){

if(e.target.id === "openRecipeFinder"){
document.getElementById("recipeModal").classList.remove("hidden");
}

if(e.target.id === "closeRecipeModal"){
++recipeSearchVersion;++recipePickVersion;
document.getElementById("recipeModal").classList.add("hidden");
}

});


// ======================================================
// CARGAR MENU CUANDO SE CONOZCA EL HOGAR ACTIVO
// ======================================================
updateWeekHeader();
window.addEventListener("micasa:household-ready", event => {
  const householdId = event.detail?.householdId || window.currentHouseholdId;
  loadMenuFromFirebase(householdId).catch(error => {
    console.error("No se pudo cargar el menú del hogar:", error);
  });
});

// También cubre el caso en que auth.js ya haya terminado antes de que este
// archivo registre el listener.
if (window.currentHouseholdId) {
  loadMenuFromFirebase(window.currentHouseholdId).catch(error => {
    console.error("No se pudo cargar el menú del hogar:", error);
  });
}
window.micasaRefreshMenu=()=>loadMenuFromFirebase(window.currentHouseholdId).catch(error=>console.warn("No se pudo actualizar el menú",error));

