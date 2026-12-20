(() => {
'use strict';
const $=s=>document.getElementById(s);
const fields=['symbol','decimals','a','b','policy','csv'];
const sampleIds=['demo','precision','blank'];
const classDelta=n=>n<0n?'loss':n>0n?'gain':'';
const signed=n=>n>0n?'+'+n.toString():n.toString();
const units=n=>n===1n || n===-1n?'base unit':'base units';
const text=(id,value)=>{$(id).textContent=value;};
function add(tag,txt,attrs={}){
  const el=document.createElement(tag);
  if(txt!==null) el.textContent=txt;
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  return el;
}
let result=null, selected=null, generation=0;
function read(){return Object.fromEntries(fields.map(name=>[name,$(name).value]));}
function markPreset(id){for(const name of sampleIds) $(name).setAttribute('aria-pressed',String(id===name));}
function load(plan,id){
  generation++;
  for(const name of fields) $(name).value=plan[name];
  selected=null;markPreset(id);refresh();
}
function say(s){text('announcement',s);}
function showError(msg){
  const e=$('error');e.hidden=false;e.textContent=msg;
}
function fail(err){
  result=null;$('result-data').hidden=true;$('invalid').hidden=false;
  $('export').disabled=true;$('save').disabled=true;
  showError(err.message);
}
function pick(key){
  if(!result?.rows.some(r=>r.key===key))return;
  selected=key;
  for(const el of $('result-data').querySelectorAll('button[data-choice]')){
    const active=el.getAttribute('data-choice')===key;
    el.setAttribute('aria-pressed',String(active));
    if(el.closest('tr')) el.closest('tr').classList.toggle('selected',active);
  }
  inspect();
}
function choice(r,label){
  const el=add('button',r.id,{type:'button','data-choice':r.key,'aria-pressed':String(r.key===selected),'aria-label':label? r.id+' rounding trace' : r.id});
  el.title=r.id;
  el.addEventListener('click',()=>pick(r.key));
  return el;
}
function inspect(){
  const r=result.rows.find(row=>row.key===selected);
  if(!r)return;
  text('inspect-title',r.id+' · exact rounding');
  const d=result.a.denominator, dl=$('audit-lines');
  dl.replaceChildren();
  const line=(name,value)=>dl.append(add('dt',name),add('dd',String(value)));
  line('Baseline floor + remainder',r.a.floor+' + '+r.a.remainder+'/'+d);
  line('Candidate floor + remainder',r.b.floor+' + '+r.b.remainder+'/'+d);
  if(result.policy==='largest'){
    line('Baseline remainder rank',r.a.rank+' · '+result.a.floorDust+' extra units');
    line('Candidate remainder rank',r.b.rank+' · '+result.b.floorDust+' extra units');
  }
  line('Baseline extra unit',r.a.bonus?'Awarded':'Not awarded');
  line('Candidate extra unit',r.b.bonus?'Awarded':'Not awarded');
  line('Baseline token amount',Core.formatAmount(r.a.amount,result.decimals)+' '+result.symbol);
  line('Candidate token amount',Core.formatAmount(r.b.amount,result.decimals)+' '+result.symbol);
}
function render(){
  const r=result, delta=r.b.budget-r.a.budget;
  text('aTotal',Core.formatAmount(r.a.budget,r.decimals)+' '+r.symbol);
  text('bTotal',Core.formatAmount(r.b.budget,r.decimals)+' '+r.symbol);
  text('difference',signed(delta));
  const surprise=delta>0n && r.down.length>0;
  $('banner').classList.toggle('surprise',surprise);
  if(surprise){
    text('verdict','More budget. Less for '+r.down.length+' recipient'+(r.down.length===1?'':'s')+'.');
    const names=r.down.slice(0,3).map(row=>row.id).join(', ')+(r.down.length>3?' and others':'');
    text('explanation',names+(r.down.length===1?' loses one or more allocation units':' lose allocation units')+' even though the budget grows. Largest remainders can change rank; this is the Alabama paradox.');
  }else if(r.policy==='floor'){
    text('verdict','Leftover units stay unassigned.');
    text('explanation','Baseline: '+r.a.unassigned+' '+units(r.a.unassigned)+'. Candidate: '+r.b.unassigned+' '+units(r.b.unassigned)+'. No recipient is rounded up.');
  }else{
    text('verdict',r.up.length+' gain · '+r.down.length+' lose · '+(r.rows.length-r.up.length-r.down.length)+' unchanged');
    text('explanation','Baseline relays '+r.a.floorDust+' extra '+units(r.a.floorDust)+'; candidate relays '+r.b.floorDust+'. Equal remainders are ordered by recipient ID, case-insensitively.');
  }
  say($('verdict').textContent);
  if(!r.rows.some(row=>row.key===selected))selected=(r.down[0]||r.rows[0]).key;
  const sorted=r.rows.slice().sort((a,b)=>a.delta!==b.delta?(a.delta<b.delta?-1:1):a.key<b.key?-1:1);
  const max=r.rows.reduce((acc,row)=>row.a.amount>acc ? (row.a.amount>row.b.amount?row.a.amount:row.b.amount) : row.b.amount>acc?row.b.amount:acc,0n);
  const width=n=>max===0n?'0%':Number(n*10000n/max)/100+'%';
  const strands=$('strands');strands.replaceChildren();
  for(const row of sorted.slice(0,8)){
    const band=add('div',null,{class:'strand'});
    const track=add('div',null,{class:'track',role:'img','aria-label':'Baseline '+row.a.amount+'; candidate '+row.b.amount+' base units'});
    const a=add('span',null,{class:'bar a'}), b=add('span',null,{class:'bar b'});
    a.style.width=width(row.a.amount); b.style.width=width(row.b.amount); track.append(a,b);
    band.append(choice(row,true),track,add('span',signed(row.delta),{class:'net '+classDelta(row.delta)}));
    strands.append(band);
  }
  text('overflow',sorted.length>8?'Showing eight recipients, ordered by net change. All '+sorted.length+' are in the ledger and export.':'Green top: baseline · Gold bottom: candidate');
  const tbody=$('ledger-body');tbody.replaceChildren();
  const existing=document.createDocumentFragment();
  for(const row of sorted){
    const tr=add('tr',null,{class:row.key===selected?'selected':''});
    const first=add('td',null);first.append(choice(row,false));
    tr.append(first,add('td',String(row.weight)),add('td',String(row.a.amount)),add('td',String(row.b.amount)),add('td',signed(row.delta),{class:classDelta(row.delta)}));
    existing.append(tr);
  }
  tbody.append(existing);
  const tr=add('tr',null), rem=r.b.unassigned-r.a.unassigned;
  tr.append(add('td','Unassigned',{colspan:'2'}),add('td',String(r.a.unassigned)),add('td',String(r.b.unassigned)),add('td',signed(rem),{class:classDelta(rem)}));
  $('ledger-footer').replaceChildren(tr);
  inspect();
}
function refresh(){
  try{
    result=Core.calculate(read());
    $('error').hidden=true;$('invalid').hidden=true;$('result-data').hidden=false;
    $('export').disabled=false;$('save').disabled=false;
    render();
  }catch(err){fail(err);}
}
function download(name,content,type){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=add('a',null,{download:name,href:url});
  document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),4000);
}
for(const f of fields) $(f).addEventListener('input',()=>{generation++;markPreset(null);refresh();});
$('policy').addEventListener('change',()=>{generation++;markPreset(null);refresh();});
$('input').addEventListener('submit',e=>e.preventDefault());
$('demo').addEventListener('click',()=>load(Core.EXAMPLE,'demo'));
$('precision').addEventListener('click',()=>load(Core.PRECISION,'precision'));
$('blank').addEventListener('click',()=>load(Core.BLANK,'blank'));
$('step').addEventListener('click',()=>{
  const p=read();
  try{
    const d=Core.precision(p.decimals), a=Core.parseAmount(p.a,d,'Baseline budget');
    if(a===Core.MAX) throw new Error('Baseline already equals the maximum uint256 amount.');
    $('b').value=Core.formatAmount(a+1n,d);generation++;markPreset(null);refresh();
  }catch(error){showError(error.message);}
});
$('export').addEventListener('click',()=>{if(result)download('remainder-relay-audit.csv',Core.auditCSV(result),'text/csv;charset=utf-8');});
$('save').addEventListener('click',()=>{if(result)download('remainder-relay-plan.json',Core.planJSON(read()),'application/json');});
$('open').addEventListener('click',()=>$('plan-file').click());
$('plan-file').addEventListener('change',async e=>{
  const f=e.target.files[0], token=++generation;e.target.value='';
  if(!f)return;
  try{
    if(f.size>161000)throw new Error('Plan files must be under 161,000 bytes.');
    const p=Core.openPlan(await f.text());
    if(token===generation){load(p,null);say('Saved plan opened.');}
  }catch(error){if(token===generation)showError(error.message+' The current plan was not replaced.');}
});
load(Core.EXAMPLE,'demo');
})();
