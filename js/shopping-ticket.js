// Mantiene el cálculo de la compra: cantidad numérica × precio unitario.
export function productLineTotal(product) {
  const quantity = Number(product?.qty);
  const price = Number(product?.price);
  return (Number.isFinite(quantity) && Number.isFinite(price)) ? quantity * price : 0;
}
export function summarizeProducts(products) {
  const completed = products.filter(product => product.completed === true).length;
  return { total: products.reduce((sum, product) => sum + productLineTotal(product), 0), completed, count:products.length };
}
export function compareProducts(a,b) {
  const byCompleted = Number(a.completed === true) - Number(b.completed === true);
  if (byCompleted) return byCompleted;
  const timestamp = value => {
    if (typeof value?.toMillis === "function") return value.toMillis();
    if (typeof value?.seconds === "number") return value.seconds * 1000;
    return Date.parse(value || "") || 0;
  };
  return timestamp(b.createdAt) - timestamp(a.createdAt);
}
