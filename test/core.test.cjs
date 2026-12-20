'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const c=require('../src/core.cjs');
const get=b=>b.rows.map(r=>r.amount);
const plan=(changes)=>({...c.EXAMPLE,...changes});
function random(seed){let x=seed;return (n)=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};}
const cases=(n)=>Array.from({length:n},(_,i)=>i);
const fmt=(n)=>c.formatAmount(n,0);
test('25 → 26 independently verified allocation paradox',()=>{
  const d=c.calculate(c.EXAMPLE);
  assert.deepEqual(get(d.a),[7n,7n,4n,3n,3n,1n]);assert.deepEqual(get(d.b),[8n,8n,5n,2n,2n,1n]);
  assert.deepEqual(d.down.map(r=>r.key),['orbit','signal']);
  assert.equal(d.rows[3].a.rank,2);assert.equal(d.rows[3].b.rank,4);
});
test('the floor policy accounts for all dust and is monotone',()=>{
  const r=c.calculate(plan({policy:'floor'}));
  assert.equal(r.a.unassigned,3n);assert.equal(r.b.unassigned,3n);
  assert.equal(r.down.length,0);assert.deepEqual(get(r.a),[7n,7n,4n,2n,2n,0n]);
});
test('ties order by lowercase ID, not order or case; zero rows get no dust',()=>{
  const r=c.calculate(plan({csv:'Za,1\n01,0\nb,1\nA,1',a:'1',b:'2'}));
  assert.deepEqual(get(r.a),[0n,0n,0n,1n]);assert.deepEqual(get(r.b),[0n,0n,1n,1n]);
  assert.deepEqual(r.b.rows.filter(r=>r.bonus).map(r=>r.id),['b','A']);
});
test('zero amounts and a single positive recipient',()=>{
  for(const p of ['floor','largest']){
    const r=c.calculate(plan({a:'0',b:'773',csv:'Zero,0\nWhole,2',policy:p}));
    assert.deepEqual(get(r.a),[0n,0n]);assert.deepEqual(get(r.b),[0n,773n]);
    assert.equal(r.a.unassigned,0n);assert.equal(r.b.unassigned,0n);
  }
});
test('largest uint256 budget with larger-than-uint256 intermediates',()=>{
  const r=c.calculate(plan({a:String(c.MAX-1n),b:String(c.MAX),csv:'first,'+c.MAX+'\nnext,'+c.MAX}));
  assert.equal(r.b.denominator,2n*c.MAX);
  assert.deepEqual(get(r.b),[(c.MAX+1n)/2n,(c.MAX-1n)/2n]);
  assert.throws(()=>c.calculate(plan({a:fmt(c.MAX+1n)})),/uint256/);
});
test('full ERC-20 uint8 decimal range and decimal syntax',()=>{
  const dust='0.'+'0'.repeat(254)+'1';
  assert.equal(c.parseAmount(dust,255),1n);assert.equal(c.formatAmount(1n,255),dust);
  assert.equal(c.formatAmount(c.parseAmount('00024.000006',6),6),'24.000006');
  assert.equal(c.parseAmount(c.formatAmount(c.MAX,255),255),c.MAX);
  for(const s of ['1e0','-1','1,000','+1','.1','1.','0x1','1.0000001','','Infinity']) assert.throws(()=>c.parseAmount(s,6));
  for(const s of ['256','2.5','-1','e','0010',null,'',' 6']) assert.throws(()=>c.precision(s));
});
test('2400 format→parse round trips across huge exact amounts',()=>{
  const rnd=random(54813);
  for(const i of cases(2400)){
    const n=(BigInt(rnd(2**30))<<225n) | BigInt(rnd(2**30));
    const d=i%256;
    assert.equal(c.parseAmount(c.formatAmount(n,d),d),n);
  }
});
test('strict line-aware import including BOM, CRLF and maximum size',()=>{
  assert.equal(c.parseWeights('\uFEFFId,Weight\r\nA,00001\r\n\r\nB,3')[1].weight,3n);
  for(const csv of ['test\n','A,1,2','A,-1','A,1.2','A,5\na,1','-Foo,1','=SUM(1),1','A,0\nB,0', 'A,'+(c.MAX+1n),'A,'+'9'.repeat(79)]) assert.throws(()=>c.parseWeights(csv),undefined,csv);
  assert.equal(c.parseWeights(cases(500).map(k=>'x'+k+',1').join('\n')).length,500);
  assert.throws(()=>c.parseWeights(cases(501).map(k=>'x'+k+',1').join('\n')),/at most 500/);
});
test('6,400 weighted cases: conservation, quotas, dust, row-order invariance, floor monotonicity',()=>{
  const rnd=random(909099);
  for(const i of cases(6400)){
    const n=1+rnd(14), budget=BigInt(rnd(4000)), weights=Array.from({length:n},(_,j)=>({id:'R'+j,key:'r'+j,weight:j===0?1n+BigInt(rnd(20)):BigInt(rnd(20))}));
    const {rows,unassigned,floorDust,denominator}=c.allocate(weights,budget,'largest');
    const reordered=c.allocate([...weights].reverse(),budget,'largest');
    const floor=c.allocate(weights,budget,'floor'), floor2=c.allocate(weights,budget+1n,'floor');
    assert.equal(rows.reduce((s,r)=>s+r.amount,0n),budget);
    assert.equal(unassigned,0n);assert.equal(floor.unassigned,floorDust);
    assert.equal(floor.rows.reduce((s,r)=>s+r.amount,0n)+floor.unassigned,budget);
    assert.ok(floorDust<BigInt(n));
    for(let j=0;j<n;j++){
      const v=rows[j], product=budget*weights[j].weight;
      assert.ok(v.amount >= product/denominator && v.amount <= (product+denominator-1n)/denominator);
      assert.equal(v.amount,reordered.rows[n-1-j].amount);
      assert.ok(floor2.rows[j].amount>=floor.rows[j].amount);
    }
  }
});
test('1,800 oracle cases: largest remainder minimizes total absolute quota error over all quota-respecting splits',()=>{
  const rnd=random(75121);
  for(const i of cases(1800)){
    const n=2+i%7, weights=Array.from({length:n},(_,j)=>({id:String(j),key:String(j),weight:BigInt(1+rnd(30))}));
    const d=weights.reduce((s,r)=>s+r.weight,0n), b=BigInt(rnd(997)), out=c.allocate(weights,b,'largest');
    const abs=x=>x<0n?-x:x;
    let minimum=null;
    for(let bits=0;bits<(1<<n);bits++){
      let sum=0n,error=0n;
      for(let j=0;j<n;j++){
        const numerator=b*weights[j].weight, v=numerator/d+BigInt(bits>>j&1);
        sum+=v;error+=abs(d*v-numerator);
      }
      if(sum===b && (minimum===null||error<minimum)) minimum=error;
    }
    assert.equal(out.rows.reduce((s,r)=>s+abs(r.amount*d-r.weight*b),0n),minimum);
  }
});
test('CSV contains exact strings, delta and explicit unassigned row with 19 columns',()=>{
  const r=c.calculate(c.PRECISION), audit=c.auditCSV(r), [header,...lines]=audit.trim().split('\r\n').map(l=>l.split(','));
  assert.equal(header.length,19);assert.equal(lines.length,5);
  assert.ok(lines.every(l=>l.length===19));assert.equal(lines.at(-1)[0],'__unassigned__');
  assert.ok(lines.slice(0,-1).every(line=>line[2]==='MINT'&&line[5]==='24000005'&&line[6]==='24000006'));
  assert.ok(!audit.includes('e+'));
  assert.deepEqual(c.auditCSV(c.calculate(plan({csv:'C,2\nB,1'}))),c.auditCSV(c.calculate(plan({csv:'B,1\nC,2'}))));
});
test('portable plan validates before return and tolerates no malformed plan contents',()=>{
  for(const p of [c.EXAMPLE,c.PRECISION,c.BLANK,plan({b:String(c.MAX)})]) assert.deepEqual(c.openPlan(c.planJSON(p)),p);
  for(const src of ['', '{}','null','1','{"format":"remainder-relay-1","symbol":"<svg>"}','{"format":"remainder-relay-2"}']) assert.throws(()=>c.openPlan(src));
});
