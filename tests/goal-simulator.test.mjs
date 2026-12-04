import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GOAL_DEFAULTS,simulateMonthlyGoal,mountGoalSimulator} from '../aluno/diario-de-trade/modules/goal-simulator.js';

const scenario=(changes={})=>simulateMonthlyGoal({...GOAL_DEFAULTS,risk:5,...changes});
test('Default has no goal, but estimates the scenario without inventing a progress percentage',()=>{
  const d=simulateMonthlyGoal(GOAL_DEFAULTS);
  assert.equal(GOAL_DEFAULTS.target,0);assert.equal(GOAL_DEFAULTS.risk,50);
  assert.equal(d.expectancy,25);assert.equal(d.monthly,1000);assert.equal(d.monthlyR,20);
  assert.equal(d.requiredTrades,null);assert.equal(d.coverage,null);assert.equal(d.difference,null);
});
test('100 target with risk 5, 2:1 and 50% expects 40 trades',()=>{
  const d=scenario({target:100});assert.equal(d.requiredTrades,40);assert.equal(d.coverage,100);assert.equal(d.difference,0);
  assert.ok(Math.abs(d.breakEven-100/3)<1e-10);
});
test('Fees are charged per trade and increase break-even',()=>{
  const d=scenario({target:100,fees:.5});assert.equal(d.expectancy,2);assert.equal(d.monthly,80);assert.equal(d.requiredTrades,50);assert.equal(d.coverage,80);assert.equal(d.difference,-20);
  assert.equal(d.breakEven,100*5.5/15);
});
test('Positive expectancy estimates the required integer count upward, even with zero projected trades',()=>{
  const d=scenario({target:101,trades:0});assert.equal(d.requiredTrades,41);assert.equal(d.monthly,0);assert.equal(d.coverage,0);assert.equal(d.difference,-101);
});
test('Loss and break-even do not produce a fictitious required number of trades',()=>{
  const loss=scenario({target:100,winRate:20});assert.equal(loss.monthly,-80);assert.equal(loss.requiredTrades,null);assert.equal(loss.coverage,-80);assert.equal(loss.difference,-180);
  const zero=scenario({target:100,winRate:100/3});assert.equal(zero.expectancy,0);assert.equal(zero.requiredTrades,null);
  const costly=scenario({target:100,winRate:100,fees:15});assert.equal(costly.monthly,-200);assert.ok(costly.breakEven>100);
});
test('Projection can exceed target',()=>{
  const d=scenario({target:50});assert.equal(d.requiredTrades,20);assert.equal(d.coverage,200);assert.equal(d.difference,50);
});
test('Invalid risk, target, count, fees, win rate and ratio cannot yield a projection',()=>{
  for(const change of [{risk:0},{risk:-1},{target:-1},{target:NaN},{rr:0},{winRate:101},{winRate:-1},{trades:1.5},{trades:-1},{fees:-1},{fees:Infinity}])assert.equal(scenario(change),null);
});

const html=readFileSync(new URL('../aluno/diario-de-trade/index.html',import.meta.url),'utf8');
const panel=html.slice(html.indexOf('<section id="screen-goal"'),html.indexOf('<section id="screen-journal"'));
test('Uses the diary navigation, explicit zero default, slider inputs and native hover/click help',()=>{
  assert.match(html,/data-screen="goal" data-label="Simulador de meta"/);
  assert.match(html,/mountGoalSimulator\(\$\("screen-goal"\)\)/);
  assert.match(html,/diaryFilters"\)\.classList\.toggle\("hidden",name==="goal"\)/);
  assert.match(panel,/id="goalTarget" type="number"[^>]+value="0"/);
  assert.match(panel,/id="goalRisk" type="range"[^>]+value="50"/);
  for(const [id,step] of Object.entries({goalRisk:'0.01',goalRR:'0.01',goalWinRate:'0.01',goalTrades:'1'})){
    const slider=panel.match(new RegExp('id="'+id+'" type="range"[^>]+'))[0];
    const exact=panel.match(new RegExp('id="'+id+'Exact" type="number"[^>]+'))[0];
    for(const attr of ['min','max','step','value']){
      assert.equal(slider.match(new RegExp(attr+'="([^"]+)"'))[1],exact.match(new RegExp(attr+'="([^"]+)"'))[1]);
    }
    assert.ok(exact.includes('step="'+step+'"'));assert.ok(exact.includes('required'));
  }
  for(const id of ['goalTarget','goalCurrency','goalRisk','goalRR','goalWinRate','goalTrades','goalFees','goalMonthly','goalExpectancy','goalMonthlyR','goalRequired','goalBreakEven','goalCoverage','goalDifference','goalProgress']){
    assert.match(panel,new RegExp('class="field-help-button"[^>]+aria-controls="'+id+'Help"[^>]+title="[^"]+"'));
    assert.match(panel,new RegExp('id="'+id+'Help" class="field-help-text" hidden'));
  }
  assert.doesNotMatch(panel,/student_id|supabase|saveTradeButton/);
  assert.match(html,/e\.target\.closest\("\.field-help-button"\)/);
});
function simulatedRoot(){
  const elements=new Map(),callbacks=new Map();
  const create=(id,value='')=>{
    const classes=new Set(),attrs=new Map();
    const el={id,value:String(value),textContent:'',validity:{valid:true},
      addEventListener(type,fn){callbacks.set(id+':'+type,fn)},
      classList:{toggle(name,on){on?classes.add(name):classes.delete(name)},contains(name){return classes.has(name)}},
      setAttribute(k,v){attrs.set(k,v)},getAttribute(k){return attrs.get(k)}};
    elements.set(id,el);return el;
  };
  for(const [match,id] of panel.matchAll(/\bid="([^"]+)"/g))if(!elements.has(id))create(id);
  for(const [id,value] of Object.entries({goalTarget:0,goalRisk:50,goalRR:2,goalWinRate:50,goalTrades:40,goalFees:0,goalCurrency:'USD'}))elements.get(id).value=String(value);
  const currencyTokens=[{textContent:'USD'}];
  const root={dataset:{},querySelector(s){return elements.get(s.slice(1))},querySelectorAll(s){return s==='[data-goal-currency]'?currencyTokens:[]}};
  const get=id=>elements.get(id);
  const change=(id,value,event='input')=>{get(id).value=String(value);callbacks.get(id+':'+event)()};
  return {root,get,change,currencyTokens,click:id=>callbacks.get(id+':click')()};
}
test('Mount updates every live result, compares the editable goal and keeps currency consistent',()=>{
  const {root,get,change,currencyTokens}=simulatedRoot();mountGoalSimulator(root);
  assert.equal(get('goalMonthly').textContent.replace(/\s/g,''),'US$1.000,00');assert.equal(get('goalRequired').textContent,'—');assert.equal(get('goalCoverage').textContent,'—');assert.equal(get('goalProgress').value,0);
  change('goalRisk',5);change('goalTarget',100);assert.equal(get('goalRequired').textContent,'40');assert.equal(get('goalCoverage').textContent,'100,0%');assert.equal(get('goalProgress').value,100);
  change('goalFees',.5);assert.equal(get('goalRequired').textContent,'50');assert.equal(get('goalCoverage').textContent,'80,0%');assert.equal(get('goalProgress').value,80);
  assert.equal(get('goalDifferenceLabel').textContent,'Falta na projeção');
  change('goalCurrency','BRL','change');assert.equal(currencyTokens[0].textContent,'BRL');assert.match(get('goalMonthly').textContent,/R\$\s*80,00/);
  change('goalWinRate',0);assert.equal(get('goalRequired').textContent,'—');assert.equal(get('goalProgress').value,0);assert.ok(get('goalMonthly').classList.contains('neg'));
  assert.equal(mountGoalSimulator(root),null);
});
test('Reset, blank target and invalid fields are handled without retaining wrong values',()=>{
  const {root,get,change,click}=simulatedRoot();mountGoalSimulator(root);
  change('goalTarget',200);change('goalTrades',20);change('goalRisk',20);click('goalReset');
  assert.equal(get('goalTarget').value,'0');assert.equal(get('goalRisk').value,'50');assert.equal(get('goalRiskExact').value,'50');assert.equal(get('goalTrades').value,'40');assert.equal(get('goalTradesExact').value,'40');assert.equal(get('goalRequired').textContent,'—');
  change('goalTarget','');assert.equal(get('goalCoverage').textContent,'—');
  get('goalFees').validity.valid=false;change('goalFees',-.1);
  assert.equal(get('goalMonthly').textContent,'—');assert.match(get('goalStatus').textContent,/Confira/);
});

test('Each manually typed value updates its slider and live estimates; dragging updates the exact input',()=>{
  const {root,get,change}=simulatedRoot();mountGoalSimulator(root);
  for(const [id,v] of Object.entries({goalRisk:'47.35',goalRR:'1.85',goalWinRate:'53.25',goalTrades:'37'})){
    change(id+'Exact',v);assert.equal(get(id).value,v);assert.equal(get(id+'Exact').value,v);
  }
  const result=simulateMonthlyGoal({target:0,risk:47.35,rr:1.85,winRate:53.25,trades:37,fees:0});
  assert.equal(get('goalMonthly').textContent,new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(result.monthly));
  for(const [id,v] of Object.entries({goalRisk:'64.25',goalRR:'2.32',goalWinRate:'48.75',goalTrades:'21'})){
    change(id,v);assert.equal(get(id+'Exact').value,v);
  }
});
test('Incomplete or out-of-range exact entries never silently use the previous slider value',()=>{
  const {root,get,change,click}=simulatedRoot();mountGoalSimulator(root);
  change('goalRiskExact','');assert.equal(get('goalRisk').value,'50');assert.equal(get('goalMonthly').textContent,'—');assert.equal(get('goalRiskExact').getAttribute('aria-invalid'),'true');
  change('goalRiskExact','125.75');assert.equal(get('goalRisk').value,'125.75');assert.equal(get('goalRiskExact').getAttribute('aria-invalid'),'false');
  get('goalRiskExact').validity.valid=false;change('goalRiskExact','501');assert.equal(get('goalRisk').value,'125.75');assert.equal(get('goalMonthly').textContent,'—');
  get('goalRiskExact').validity.valid=true;change('goalRisk','12.34');assert.equal(get('goalRiskExact').value,'12.34');assert.equal(get('goalRiskExact').getAttribute('aria-invalid'),'false');
  change('goalRRExact','1.25');change('goalWinRateExact','62.5');change('goalTradesExact','28');click('goalReset');
  for(const [id,v] of Object.entries({goalRisk:'50',goalRR:'2',goalWinRate:'50',goalTrades:'40'})){assert.equal(get(id).value,v);assert.equal(get(id+'Exact').value,v);}
});
