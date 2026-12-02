import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const admin = fs.readFileSync(new URL('../admin/index.html', import.meta.url),'utf8');
const saveCode = admin.slice(admin.indexOf('async function saveTradeAnalysisReview()'),admin.indexOf('function editTradeAnalysisReview('));
const storageCode = admin.slice(admin.indexOf('function storedReviewImages('),admin.indexOf('const tradeAnalysisPasteZone ='));
function setup({existing=null, files=[], failAt=-1, failDB=false, failRefresh=false}={}) {
  const uploads=[], removals=[], writes=[], messages=[];
  const fields = {tradeAnalysisInstrument:{value:'WMT'},tradeAnalysisTopic:{value:'Gestão de risco'},reviewNoticeStatus:{}};
  const supabase = {
    storage:{from(bucket){assert.equal(bucket,'trade-review-images');return {
      async upload(path,file,options){if(uploads.length===failAt)return {error:new Error('upload failed')};uploads.push({path,file,options});return {error:null}},
      async remove(paths){removals.push([...paths]); return {error:null}}
    }}},
    from(table){assert.equal(table,'trade_analysis_reviews');return {
      async insert(payload){writes.push(payload);return {error:failDB?new Error('db failed'):null}},
      update(payload){writes.push(payload);return {async eq(){return {error:failDB?new Error('db failed'):null}}}}
    }}
  };
  const context=vm.createContext({
    document:{getElementById:id=>fields[id]||{}}, crypto, Date, console:{error(){},warn(){}},
    tradeAnalysisTitle:{value:'WMT'},tradeAnalysisExplanation:{value:'Contexto'},
    tradeAnalysisActive:{checked:true},saveTradeAnalysisButton:{},
    selectedReviewImages:()=>files.map((file,i)=>({file,label:['1h','15m','5m','2m'][i]})),
    allTradeAnalysisReviews:existing?[existing]:[],editingTradeAnalysisReviewId:existing?.id||null,
    reviewImageTypes:new Set(['image/png','image/jpeg','image/webp','image/gif']),maxReviewImageBytes:5*1024*1024,
    showMessage:(...args)=>messages.push(args),supabase,resetTradeAnalysisForm(){},async loadTradeAnalysisReviews(){if(failRefresh)throw Error('refresh failed')},
    async dispatchReviewNotices(){},async loadReviewEngagement(){}
  });
  vm.runInContext(storageCode+'\n'+saveCode,context);
  return {run:()=>vm.runInContext('saveTradeAnalysisReview()',context),uploads,removals,writes,messages};
}
const file = n => new File(['a'],n+'.png',{type:'image/png'});
test('Uploads four independent files and retains the original legacy path contract', async()=>{
  const t=setup({files:[file('one'),file('two'),file('three'),file('four')]});await t.run();
  assert.equal(t.uploads.length,4);assert.equal(t.writes.length,1);
  assert.equal(t.writes[0].image_path,t.uploads[0].path);
  assert.deepEqual(Array.from(t.writes[0].chart_images,e=>e.label),['1h','15m','5m','2m']);
  assert.equal(t.removals.length,0);
});
test('Upload failure and row failure clean up only newly uploaded objects',async()=>{
  const t=setup({files:[file('one'),file('two')],failAt:1});await t.run();assert.equal(t.writes.length,0);assert.deepEqual(t.removals,[[t.uploads[0].path]]);
  const r=setup({files:[file('one'),file('two')],failDB:true});await r.run();assert.deepEqual(r.removals,[r.uploads.map(a=>a.path)]);
});
test('Text-only edit preserves old files; replacement removes old objects only after the row save',async()=>{
  const existing={id:9,image_path:'old-1',chart_images:[{path:'old-1',label:'1h'},{path:'old-2',label:'5m'}]};
  const t=setup({existing});await t.run();assert.equal(t.writes[0].image_path,'old-1');assert.equal(t.writes[0].chart_images.length,2);assert.equal(t.removals.length,0);
  const r=setup({existing,files:[file('new')]});await r.run();assert.deepEqual(r.removals,[['old-1','old-2']]);assert.equal(r.writes[0].image_path,r.uploads[0].path);
});
test('A post-save refresh failure never removes an image already referenced by the saved review',async()=>{
  const t=setup({files:[file('one')],failRefresh:true});await t.run();assert.equal(t.writes.length,1);assert.deepEqual(t.removals,[]);assert.match(t.messages.at(-1)[0],/Análise salva/);
});
