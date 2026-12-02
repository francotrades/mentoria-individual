import test from 'node:test';
import assert from 'node:assert/strict';
import {chartEntries, chartCrop} from '../assets/trade-chart-viewer.js';
test('Legacy review keeps the original image, including 50 existing publications', () => {
  for (const chart_images of [undefined,null,[],[{path:'stale',label:'5m'}]]) {
    assert.deepEqual(chartEntries({image_path:'legacy',chart_images}),[{path:'legacy',label:'Imagem original'}]);
  }
});
test('Separate original files and mentor-supplied timeframe labels retain order', () => {
  const chart_images = [{path:'a',label:'15m'},{path:'b',label:'1h'},{path:'c',label:'5m'},{path:'d',label:'2m'}];
  assert.deepEqual(chartEntries({image_path:'a',chart_images}),chart_images);
  assert.deepEqual(chartEntries({image_path:'a',chart_images:[{path:'a',label:''}]}),[{path:'a',label:'Gráfico 1'}]);
});
test('Invalid legacy data falls back to its original object', () => {
  assert.deepEqual(chartEntries({image_path:'a',chart_images:[{path:'a',label:'1h'},{path:null,label:'5m'}]}),[{path:'a',label:'Imagem original'}]);
  assert.deepEqual(chartEntries({}),[]);
});
test('Quadrants cover every source pixel, also when dimensions are odd', () => {
  const rows = Array.from({length:4},(_,i)=>chartCrop(1601,901,i));
  assert.deepEqual(rows,[{x:0,y:0,width:800,height:450},{x:800,y:0,width:801,height:450},{x:0,y:450,width:800,height:451},{x:800,y:450,width:801,height:451}]);
  assert.deepEqual(chartCrop(1601,901,-1),{x:0,y:0,width:1601,height:901});
  assert.equal(rows.reduce((n,r)=>n+r.width*r.height,0),1601*901);
});
