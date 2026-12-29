'use strict';
// Exercise the real event handlers with a deterministic clock. No pixel or encoder claims.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function exercise(source) {
  const nodes = new Map(), pending = new Map();
  let clock = 0, next = 0, checks = 0;
  function equal(a,b,message){ assert.equal(a,b,message); checks++; }
  const ctx = new Proxy({}, { get(t,k){
    if (k in t) return t[k];
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop(){} });
    return () => {};
  }});
  function el(id) {
    if (!nodes.has(id)) {
      const listeners = Object.create(null);
      nodes.set(id, {
        id, dataset:{}, value:id === 'palette' ? 'blue' : id === 'brightness' ? '72' : '',
        getContext(){ return ctx; },
        setAttribute(k,v){this[k] = v;},
        addEventListener(k,fn){ (listeners[k] ||= []).push(fn); },
        fire(k='click'){ assert.ok(listeners[k], id + ' ' + k); for(const fn of listeners[k])fn({target:this}); }
      });
    }
    return nodes.get(id);
  }
  const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const initial = html.match(/<button\b[^>]*id="play"[^>]*aria-label="([^"]+)"[^>]*>([^<]*)<\/button>/);
  assert.ok(initial,'missing initial play button');
  el('play').setAttribute('aria-label',initial[1]);
  el('play').textContent = initial[2];
  const shot = el('reading'); shot.dataset.frame='252';
  const box = {
    window:{}, document:{getElementById:el, querySelectorAll:q=>q==='[data-frame]'?[shot]:[]},
    performance:{now:()=>clock},
    requestAnimationFrame(fn){ pending.set(++next,fn); return next; },
    cancelAnimationFrame(id){ pending.delete(id); }
  };
  vm.runInNewContext(source,box,{filename:'app.js',timeout:3000});
  const frame = (n,why) => {
    equal(Number(el('seek').value),n,why+' / seek');
    equal(el('frame-readout').textContent,String(n+1).padStart(3,'0')+' / 432',why+' / readout');
  };
  const running = (yes,why) => {
    equal(pending.size,yes ? 1 : 0,why+' / animation loop count');
    equal(el('play').textContent,yes ? 'Pause':'Play',why+' / button');
    equal(el('play')['aria-label'],yes ? '暂停影片':'播放影片',why+' / accessible label');
  };
  const advance = ms => { clock+=ms; const jobs=[...pending.values()]; pending.clear(); for (const fn of jobs)fn(clock); };
  const seek = n=>{el('seek').value=String(n);el('seek').fire('input');};
  const replay = why=>{el('replay').fire();frame(0,why);running(true,why);advance(42);frame(1,why+' advances');};
  frame(0,'initial');running(false,'initial');
  shot.fire();frame(252,'shot');running(false,'shot');
  replay('from pause');
  advance(1000);frame(25,'24 fps');
  replay('while playing');
  for(let i=0;i<8;i++)el('replay').fire();
  running(true,'repeated presses');frame(0,'repeated presses');
  advance(126);frame(3,'single loop');
  el('play').fire();running(false,'pause');advance(1000);frame(3,'held');
  el('step-back').fire();frame(2,'back');
  el('step-forward').fire();frame(3,'forward');
  seek(431);frame(431,'seek last');running(false,'seek last');
  replay('from last frame');
  advance(18000);frame(431,'finish');running(false,'auto stop');
  el('play').fire();frame(0,'play after end');running(true,'play after end');
  advance(84);frame(2,'play after end advances');
  shot.fire();frame(252,'interrupt with shot');running(false,'interrupt with shot');
  equal(el('palette').value,'blue','preserve finish');
  equal(el('brightness').value,'72','preserve lighting');
  return {result:'PASS',checks};
}
module.exports=exercise;
if(require.main===module) console.log(JSON.stringify(exercise(fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'))));
