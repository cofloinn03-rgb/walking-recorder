const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const base=__dirname+'/';
class Element{constructor(){this.children=[];this.value='';this.textContent='';this.disabled=false;this.hidden=false;this.attributes={};}addEventListener(t,fn){this[t]=fn;}replaceChildren(){this.children=[];}appendChild(e){this.children.push(e);return e;}setAttribute(k,v){this.attributes[k]=v;}}
const nodes={},get=id=>nodes[id]??(nodes[id]=new Element()),window={};
const context={window,document:{getElementById:get,createElement:()=>new Element(),createElementNS:()=>new Element()},Date,Number,Math,Object,Error};
for(const file of ['dashboard.js','comparison.js'])vm.runInNewContext(fs.readFileSync(base+file,'utf8'),context);
const compare=window.mountWalkComparison();
assert.equal(get('compare-a').disabled,true);
const summary=mean=>({algorithm:'mean-magnitude-5s-v1',units:'m/s^2',windowSeconds:5,durationSeconds:5,readingCount:1,meanMagnitude:mean,startedAt:'2026-11-29T12:00:00Z',windows:[{offsetSeconds:0,readingCount:1,meanMagnitude:mean}]});
compare.update({A:summary(0),B:summary(1.23456)},true);
assert.equal(get('compare-a').disabled,false);
get('compare-a').value='A';get('compare-b').value='B';get('compare-b').change();
assert.equal(get('compare-results').hidden,false);assert.match(get('compare-difference').textContent,/\+1.235/);assert.equal(get('compare-rows').children.length,6);assert.match(get('compare-rows').children[5].children[1].textContent,/older analysis/);
get('compare-a').value='B';get('compare-b').value='A';get('compare-a').change();assert.match(get('compare-difference').textContent,/-1.235/);
get('compare-b').value='B';get('compare-b').change();assert.equal(get('compare-results').hidden,true);assert.match(get('compare-status').textContent,/different/);
compare.update({A:summary(1)},true);assert.equal(get('compare-a').disabled,true);assert.equal(get('compare-rows').children.length,0);
compare.update({A:summary(1),B:{...summary(2),readingCount:9}},true);get('compare-a').value='A';get('compare-b').value='B';get('compare-a').change();assert.equal(get('compare-results').hidden,true);assert.match(get('compare-status').textContent,/unavailable/);
compare.update({A:summary(1),B:summary(2)},true);get('compare-a').value='A';get('compare-b').value='B';get('compare-b').change();compare.update({},false);assert.equal(get('compare-rows').children.length,0);assert.equal(get('compare-results').hidden,true);assert.match(get('compare-status').textContent,/Sign in/);
const html=fs.readFileSync(base+'index.html','utf8');const ids=[...html.matchAll(/id="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);for(const id of Object.keys(nodes))assert.ok(ids.includes(id),id);
console.log('PASS: selection, zero mean, signed differences, missing weather, same-walk rejection, insufficient walks, invalid summaries, sign-out clearing, and DOM IDs.');

