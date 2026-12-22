import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productLineTotal,summarizeProducts,compareProducts} from '../js/shopping-ticket.js';

test('calcula el total del ticket incluyendo productos comprados',()=>{
  let products=[{qty:'2',price:'1.2',completed:false},{qty:3,price:.6,completed:false},{qty:1,price:1.85,completed:true}];
  let summary=summarizeProducts(products);
  assert.equal(summary.count,3);
  assert.equal(summary.completed,1);
  assert.equal(Math.round(summary.total*100),605);
  products[0].completed=true;
  summary=summarizeProducts(products);
  assert.equal(summary.completed,2);
  assert.equal(Math.round(summary.total*100),605);
  assert.equal(productLineTotal({qty:2}),0);
  assert.deepEqual(summarizeProducts([]),{total:0,completed:0,count:0});
});
test('ordena pendientes antes de comprados, con los más recientes primero',()=>{
  let products=[{id:'a',completed:true,createdAt:{seconds:4}},{id:'b',completed:false,createdAt:{seconds:2}},{id:'c',completed:false,createdAt:{seconds:3}}];
  assert.deepEqual(products.sort(compareProducts).map(p=>p.id),['c','b','a']);
});
