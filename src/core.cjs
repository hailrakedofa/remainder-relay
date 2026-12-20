'use strict';

const MAX = (1n << 256n) - 1n;
const LIMIT = 500;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/;
const SYMBOL = /^[A-Za-z][A-Za-z0-9]{0,9}$/;
const ERROR = (message) => { throw new Error(message); };
const int = (s, what) => {
  if (typeof s !== 'string' || !/^\d{1,78}$/.test(s)) ERROR(what + ': enter an unsigned whole number.');
  const n = BigInt(s);
  if (n > MAX) ERROR(what + ': exceeds the ERC-20 uint256 range.');
  return n;
};

function precision(s) {
  if (typeof s !== 'string' || !/^\d{1,3}$/.test(s) || +s > 255) ERROR('Token decimals must be between 0 and 255.');
  return +s;
}

function parseAmount(raw, d, what = 'Amount') {
  if (typeof raw !== 'string') ERROR(what + ': enter plain decimal notation.');
  const s = raw.trim();
  if (!/^\d{1,78}(\.\d{1,255})?$/.test(s)) ERROR(what + ': enter plain decimal notation (for example, 12.05).');
  const [whole, frac = ''] = s.split('.');
  if (frac.length > d) ERROR(what + ': more fractional digits than the token allows.');
  const n = BigInt(whole + frac.padEnd(d,'0'));
  if (n > MAX) ERROR(what + ': exceeds the ERC-20 uint256 range.');
  return n;
}

function formatAmount(n, d) {
  const sign = n < 0n ? '-' : '';
  const s = (n < 0n ? -n : n).toString().padStart(d + 1, '0');
  if (!d) return sign+s;
  const frac = s.slice(-d).replace(/0+$/, '');
  return sign+s.slice(0,-d)+(frac ? '.'+frac : '');
}

function parseWeights(csv) {
  if (typeof csv !== 'string' || csv.length > 80_000) ERROR('Weights must be text under 80,000 characters.');
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  let first = true;
  const seen = new Set(), rows = [];
  for (const [i, input] of lines.entries()) {
    if (!input.trim()) continue;
    const fields = input.split(',').map(s => s.trim());
    if (first && fields.length === 2 && fields[0].toLowerCase() === 'id' && fields[1].toLowerCase() === 'weight') { first = false; continue; }
    first = false;
    if (fields.length !== 2) ERROR('Line '+(i+1)+': use exactly two columns, id,weight.');
    const [id, weight] = fields;
    if (!ID.test(id)) ERROR('Line '+(i+1)+': use an ID with 1–32 letters, digits, dots, dashes or underscores; start with a letter or digit.');
    const key = id.toLowerCase();
    if (seen.has(key)) ERROR('Line '+(i+1)+': duplicate ID '+id+' (case-insensitive).');
    seen.add(key);
    if (rows.length >= LIMIT) ERROR('Use at most '+LIMIT+' recipient IDs.');
    rows.push({id, key, weight: int(weight, 'Weight on line '+(i+1))});
  }
  if (!rows.length) ERROR('Add at least one recipient row.');
  if (!rows.some(r=>r.weight>0n)) ERROR('At least one weight must be positive.');
  return rows;
}

function allocate(rows, budget, policy) {
  if (policy !== 'largest' && policy !== 'floor') ERROR('Choose a supported rounding policy.');
  const denominator = rows.reduce((sum, r) => sum + r.weight, 0n);
  const output = rows.map(r => {
    const numerator = budget * r.weight;
    const floor = numerator / denominator;
    return {...r, floor, remainder: numerator % denominator, amount: floor, bonus: false};
  });
  const dust = budget - output.reduce((s, r) => s + r.floor, 0n);
  if (policy === 'largest') {
    const sorted = output.slice().sort((a,b) => a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : a.key < b.key ? -1 : 1);
    sorted.forEach((r,j) => { r.rank=j+1; if(BigInt(j)<dust) { r.amount++; r.bonus=true; } });
  }
  return {budget, denominator, rows:output, floorDust:dust, unassigned:policy==='floor'?dust:0n};
}

function calculate(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) ERROR('This plan is not a Remainder Relay object.');
  if (typeof p.symbol !== 'string' || !SYMBOL.test(p.symbol)) ERROR('Symbol: use 1–10 ASCII letters or digits, starting with a letter.');
  const decimals = precision(p.decimals);
  const weights = parseWeights(p.csv);
  const a = allocate(weights, parseAmount(p.a, decimals, 'Baseline budget'), p.policy);
  const b = allocate(weights, parseAmount(p.b, decimals, 'Candidate budget'), p.policy);
  const rows = a.rows.map((r,i) => ({id:r.id,key:r.key,weight:r.weight,a:r,b:b.rows[i],delta:b.rows[i].amount-r.amount}));
  return {a,b,rows,decimals,symbol:p.symbol,policy:p.policy,down:rows.filter(r=>r.delta<0n),up:rows.filter(r=>r.delta>0n)};
}

const EXAMPLE = Object.freeze({symbol:'RLY',decimals:'0',a:'25',b:'26',policy:'largest',csv:'id,weight\nBeacon,1500\nHarbor,1500\nMeadow,900\nOrbit,500\nSignal,500\nVale,200'});
const PRECISION = Object.freeze({symbol:'MINT',decimals:'6',a:'24.000005',b:'24.000006',policy:'largest',csv:'id,weight\nArtist,5\nEditor,3\nStudio,2\nArchive,1'});
const BLANK = Object.freeze({symbol:'RLY',decimals:'6',a:'0',b:'0',policy:'largest',csv:'id,weight\nPool-A,1\nPool-B,1'});

function planJSON(p) {
  calculate(p);
  return JSON.stringify({format:'remainder-relay-1', symbol:p.symbol, decimals:p.decimals, a:p.a, b:p.b, policy:p.policy,csv:p.csv},null,2)+'\n';
}
function openPlan(s) {
  if (typeof s !== 'string' || s.length>161_000) ERROR('Plan must be JSON text under 161,000 characters.');
  let p;
  try { p = JSON.parse(s); } catch { ERROR('This file is not valid JSON.'); }
  if (!p || p.format !== 'remainder-relay-1') ERROR('This file is not a Remainder Relay v1 plan.');
  const {symbol,decimals,a,b,policy,csv} = p;
  const plan = {symbol,decimals,a,b,policy,csv};
  calculate(plan);
  return plan;
}

function auditCSV(r) {
  const header = 'id,weight,symbol,decimals,policy,baseline_budget_units,candidate_budget_units,total_weight,baseline_floor_units,baseline_remainder_numerator,baseline_extra_unit,baseline_units,baseline_token_amount,candidate_floor_units,candidate_remainder_numerator,candidate_extra_unit,candidate_units,candidate_token_amount,delta_units';
  const meta = [r.symbol, r.decimals, r.policy, r.a.budget, r.b.budget, r.a.denominator];
  const rows = [...r.rows].sort((a,b) => a.key<b.key?-1:1).map(({id,weight,a,b,delta})=>[id,weight,...meta,a.floor,a.remainder,+a.bonus,a.amount,formatAmount(a.amount,r.decimals),b.floor,b.remainder,+b.bonus,b.amount,formatAmount(b.amount,r.decimals),delta].join(','));
  const unassigned = ['__unassigned__','',...meta,'','','',r.a.unassigned,formatAmount(r.a.unassigned,r.decimals),'','','',r.b.unassigned,formatAmount(r.b.unassigned,r.decimals),r.b.unassigned-r.a.unassigned].join(',');
  return [header,...rows,unassigned].join('\r\n')+'\r\n';
}

const Core = {MAX,LIMIT,parseAmount,formatAmount,precision,parseWeights,allocate,calculate,planJSON,openPlan,auditCSV,EXAMPLE,PRECISION,BLANK};
if (typeof module==='object' && module.exports) module.exports=Core;
