// Educational monthly target simulator. Pure calculations + a local-only UI.
export const GOAL_DEFAULTS=Object.freeze({target:0,risk:50,rr:2,winRate:50,trades:40,fees:0,currency:'USD'});
export function simulateMonthlyGoal({target,risk,rr,winRate,trades,fees}){
  if(![target,risk,rr,winRate,trades,fees].every(Number.isFinite)||
     target<0||risk<=0||rr<=0||winRate<0||winRate>100||
     !Number.isSafeInteger(trades)||trades<0||fees<0) return null;
  const p=winRate/100;
  const gross=risk*(p*rr-(1-p));
  let expectancy=gross-fees;
  // Suppress floating-point noise at the mathematical break-even point.
  if(Math.abs(expectancy)<=Number.EPSILON*8*Math.max(Math.abs(gross),fees,risk,p*rr*risk)){
    expectancy=0;
  }
  const monthly=expectancy*trades,monthlyR=monthly/risk;
  if(![expectancy,monthly,monthlyR].every(Number.isFinite))return null;
  const hasTarget=target>0;
  const ratio=hasTarget&&expectancy>0?target/expectancy:null;
  const nearest=ratio===null?null:Math.round(ratio);
  const required=ratio===null?null:Math.max(1,Math.abs(ratio-nearest)<=Number.EPSILON*8*Math.max(1,ratio)?nearest:Math.ceil(ratio));
  const coverage=hasTarget?monthly/target*100:null;
  const difference=hasTarget?monthly-target:null;
  if([coverage,difference].some(n=>n!==null&&!Number.isFinite(n)))return null;
  return {expectancy,monthly,monthlyR,requiredTrades:Number.isSafeInteger(required)?required:null,
    coverage,difference,breakEven:100*((risk+fees)/(risk*(1+rr)))};
}

export function mountGoalSimulator(root){
  if(!root||root.dataset.goalMounted==='true')return null;
  root.dataset.goalMounted='true';
  const q=id=>root.querySelector('#'+id);
  const pairedIds=['goalRisk','goalRR','goalWinRate','goalTrades'];
  const otherIds=['goalTarget','goalFees','goalCurrency'];
  const number=id=>{const el=q(id);return el.value.trim()===''?null:Number(el.value);};
  const exactValid=id=>{const el=q(id+'Exact');return el.validity.valid&&Number.isFinite(number(id+'Exact'));};
  const numberFormat=(n,digits=2)=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const formatMoney=(n,currency)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
  function write(id,value,raw=null){
    const el=q(id);el.textContent=value;
    el.classList.toggle('pos',raw!==null&&raw>0);
    el.classList.toggle('neg',raw!==null&&raw<0);
  }
  function update(){
    const currency=q('goalCurrency').value==='BRL'?'BRL':'USD';
    const state={target:number('goalTarget')??0,risk:number('goalRiskExact'),rr:number('goalRRExact'),
      winRate:number('goalWinRateExact'),trades:number('goalTradesExact'),fees:number('goalFees')??0};
    const result=simulateMonthlyGoal(state);
    for(const el of root.querySelectorAll('[data-goal-currency]'))el.textContent=currency;
    for(const id of pairedIds)q(id+'Exact').setAttribute('aria-invalid',String(!exactValid(id)));
    const bar=q('goalProgress');
    const validInputs=otherIds.every(id=>q(id).validity.valid)&&pairedIds.every(exactValid);
    if(!result||!validInputs){
      for(const id of ['goalMonthly','goalExpectancy','goalMonthlyR','goalRequired','goalCoverage','goalDifference','goalBreakEven'])write(id,'—');
      q('goalDifferenceLabel').textContent='Diferença para a meta';
      q('goalStatus').textContent='Confira os parâmetros: preencha os campos numéricos dentro dos limites indicados nas barras.';
      bar.value=0;bar.setAttribute('aria-valuetext','Projeção indisponível');
      return;
    }
    write('goalMonthly',formatMoney(result.monthly,currency),result.monthly);
    write('goalExpectancy',formatMoney(result.expectancy,currency),result.expectancy);
    write('goalMonthlyR',numberFormat(result.monthlyR,1)+'R',result.monthlyR);
    write('goalRequired',result.requiredTrades===null?'—':numberFormat(result.requiredTrades,0));
    write('goalBreakEven',numberFormat(result.breakEven,2)+'%');
    write('goalCoverage',result.coverage===null?'—':numberFormat(result.coverage,1)+'%',result.coverage);
    const difference=result.difference;
    q('goalDifferenceLabel').textContent=difference===null?'Diferença para a meta':difference>=0?'Excedente projetado':'Falta na projeção';
    write('goalDifference',difference===null?'—':formatMoney(Math.abs(difference),currency),difference);
    bar.value=result.coverage===null?0:Math.max(0,Math.min(100,result.coverage));
    bar.setAttribute('aria-valuetext',result.coverage===null?'Meta não definida':numberFormat(result.coverage,1)+'% da meta projetada');
    q('goalStatus').textContent=state.target===0?'Digite uma meta maior que zero para comparar com o cenário.'
      :result.expectancy<=0?'Expectativa não positiva: não há uma quantidade teórica de trades para alcançar a meta neste cenário.'
      :difference>=0?'A expectativa do cenário alcança ou supera a meta. Isso não garante o resultado real.'
      :'A expectativa do cenário fica abaixo da meta. Não aumente o risco ou a frequência apenas para atingir o valor.';
  }
  for(const id of otherIds){
    q(id).addEventListener('input',update);
    q(id).addEventListener('change',update);
  }
  for(const id of pairedIds){
    // Keep the exact field authoritative while typing; invalid or incomplete
    // entries must not be clamped or silently counted using the last slider value.
    const slider=q(id),exact=q(id+'Exact');
    const fromSlider=()=>{exact.value=slider.value;update();};
    const fromExact=()=>{if(exactValid(id))slider.value=exact.value;update();};
    exact.value=slider.value;
    for(const event of ['input','change']){
      slider.addEventListener(event,fromSlider);
      exact.addEventListener(event,fromExact);
    }
  }
  q('goalReset').addEventListener('click',()=>{
    const ids={target:'goalTarget',risk:'goalRisk',rr:'goalRR',winRate:'goalWinRate',trades:'goalTrades',fees:'goalFees',currency:'goalCurrency'};
    for(const [name,id] of Object.entries(ids)){
      q(id).value=String(GOAL_DEFAULTS[name]);
      if(pairedIds.includes(id))q(id+'Exact').value=q(id).value;
    }
    update();
  });
  update();
  return update;
}
