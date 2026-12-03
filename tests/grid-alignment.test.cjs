const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');

function setup() {
  const button = dataset => ({dataset, handlers:{}, attrs:{},
    addEventListener(type, fn) {this.handlers[type] = fn;},
    setAttribute(key, value) {this.attrs[key] = value;},
    click() {this.handlers.click();}});
  const steps = [button({alignStep:'0.1'}), button({alignStep:'1'})];
  const directions = [[-1,0],[1,0],[0,-1],[0,1]].map(([x,y]) => button({alignX:String(x),alignY:String(y)}));
  const el = {offsetX:{value:'0.0'},offsetY:{value:'0.0'},resetAlignBtn:button({}),
    alignTools:{querySelectorAll(selector) {return selector === '[data-align-step]' ? steps : directions;}}};
  let pending;
  const c = {el, S:{img:{},mode:'chart',scale:0.5,cols:10,rows:10,
    detectedGeom:{cols:10,rows:10,originX:2,originY:3,cellW:10,cellH:10}},debounceTimers:{align:1},
    cancelUnitCellSelection(){c.cancelled=true;},
    debounce(fn){pending=fn;},clearTimeout(){pending=null;},analyze(){c.analyzed=(c.analyzed||0)+1;}};
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('  function resetAlign'),source.indexOf('  function getImageData')),c);
  vm.runInContext(source.slice(source.indexOf('  function fitGeometry'),source.indexOf('  function replaceAnalysisBase')),c);
  c.bindGridAlignment();
  return {c,el,steps,directions,flush(){if(pending){const fn=pending;pending=null;fn();}}};
}

test('方向按钮按原图像素移动网格，连续微调无浮点积累，步长可切换',()=>{
  const t=setup();
  for(let i=0;i<10;i++) t.directions[0].click();
  t.directions[2].click();
  assert.equal(t.el.offsetX.value,'-1.0');
  assert.equal(t.el.offsetY.value,'-0.1');
  let g=t.c.fitGeometry(100,100);
  assert.equal(g.originX,1.5);assert.equal(g.originY,2.95);
  assert.equal(t.c.cancelled,true);
  t.steps[1].click();t.directions[1].click();t.directions[3].click();
  assert.equal(t.steps[1].attrs['aria-pressed'],'true');
  assert.equal(t.steps[0].attrs['aria-pressed'],'false');
  assert.equal(t.el.offsetX.value,'0.0');assert.equal(t.el.offsetY.value,'0.9');
  t.flush();assert.equal(t.c.analyzed,1);
});

test('归零取消待执行的微调更新，并恢复识别原点；非图纸模式不移动',()=>{
  const t=setup();t.directions[0].click();t.el.resetAlignBtn.click();t.flush();
  assert.equal(t.c.analyzed,1);
  assert.equal(t.el.offsetX.value,'0.0');assert.equal(t.el.offsetY.value,'0.0');
  assert.equal(t.c.fitGeometry(100,100).originX,2);
  t.c.S.mode='pixel';t.directions[0].click();
  assert.equal(t.el.offsetX.value,'0.0');
});
