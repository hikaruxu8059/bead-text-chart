const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');
function setup(width = 1000, height = 500) {
  const node = () => ({style:{}, classList:{add(){},remove(){}}, handlers:{}, captures:new Set(), scrollLeft:0, scrollTop:0,
    addEventListener(type, fn){this.handlers[type]=fn;}, setAttribute(){},
    setPointerCapture(id){this.captures.add(id);}, releasePointerCapture(id){this.captures.delete(id);}, hasPointerCapture(id){return this.captures.has(id);}});
  const el = Object.fromEntries(['unitCellSpan','unitCellSize','rawWrap','rawImg','unitCellBox','selectUnitCellBtn','unitCellHint','cols','rows','keepRatio','gridSetupViewport','gridSetupDialog','zoom'].map(k=>[k,node()]));
  el.zoom.value=10;
  el.rawWrap.contains=target=>target===el.rawImg;
  el.rawImg.clientWidth=width; el.rawImg.clientHeight=height;
  el.rawImg.getBoundingClientRect=()=>({left:20,top:30,width,height});
  el.keepRatio.checked=true;
  const context={el,S:{img:{naturalWidth:2000,naturalHeight:1000},mode:'chart',scale:1,cells:[0]},document:node(),
    debounceTimers:{},clearTimeout(){},setView(){},resetAlign(){},renderPreviewZoom(){},toast(){},analyze(){context.applied=true;}};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('  var unitCellSelection'), source.indexOf('  /* ============================ 设置持久化')),context);
  context.bindUnitCellSelection();
  context.bindPreviewGestures(el.gridSetupViewport,true);
  context.pointer=(type,id,x,y,pointerType='touch',target=el.rawImg)=>el.gridSetupViewport.handlers[type]({
    type,pointerId:id,pointerType,button:0,target,clientX:20+x*width,clientY:30+y*height,preventDefault(){}});
  context.drag=(x1,y1,x2,y2)=>{
    el.selectUnitCellBtn.handlers.click();
    context.pointer('pointerdown',1,x1,y1);
    context.pointer('pointermove',1,x2,y2);
    context.selectionStyle = {...el.unitCellBox.style};
    context.pointer('pointerup',1,x2,y2);
  };
  return context;
}
test('单位格按原图比例计算，缩放与反向框选不改变行列数',()=>{
  for(const scale of [1,2]) {
    const c=setup(1000*scale,500*scale);
    c.drag(.3,.4,.28,.36);
    assert.equal(c.el.cols.value,50); assert.equal(c.el.rows.value,25);
    assert.equal(c.el.keepRatio.checked,false); assert.equal(c.applied,true);
    assert.equal(c.unitCellSelection,false); assert.equal(c.S.detectedGeom.cellW,40);
  }
});
test('点击或极小选区不修改网格，可继续框选',()=>{
  const c=setup(); c.drag(.2,.2,.201,.201);
  assert.equal(c.applied,undefined); assert.equal(c.unitCellSelection,true);
});
test('Esc 取消框选且不应用',()=>{
  const c=setup();c.el.selectUnitCellBtn.handlers.click();
  c.document.handlers.keydown({key:'Escape',preventDefault(){}} );
  assert.equal(c.unitCellSelection,false);assert.equal(c.applied,undefined);
});

test('非对角拖动与单轴拖动始终生成正方形，四个方向均适用',()=>{
  for(const scale of [1,2]) for(const sx of [-1,1]) for(const sy of [-1,1]) {
    const c=setup(1000*scale,500*scale);
    c.drag(.5,.5,.5+sx*.02,.5+sy*.01);
    assert.ok(Math.abs(parseFloat(c.selectionStyle.width)*1000-parseFloat(c.selectionStyle.height)*500)<1e-8);
    assert.equal(c.el.cols.value,50);assert.equal(c.el.rows.value,25);
  }
  const c=setup();c.drag(.5,.5,.52,.5);
  assert.equal(c.el.cols.value,50);assert.equal(c.el.rows.value,25);
});
test('靠近图像边缘时同时收缩两边，不越界且保持正方形',()=>{
  const c=setup();c.drag(.99,.5,1,.7);
  const box=c.selectionStyle;
  assert.ok(Math.abs(parseFloat(box.width)*1000-parseFloat(box.height)*500)<1e-8);
  assert.ok(parseFloat(box.left)+parseFloat(box.width)<=100+1e-8);
  assert.equal(c.el.cols.value,100);assert.equal(c.el.rows.value,50);
});

test('边长微调保留一位小数，同样行列数下仍更新实际格距',()=>{
  const c=setup();c.drag(.3,.4,.28,.36);
  c.el.unitCellSize.value='40.1';c.el.unitCellSize.handlers.change();
  assert.equal(c.el.unitCellSize.value,'40.1');
  assert.equal(c.el.cols.value,50);assert.equal(c.el.rows.value,25);
  assert.equal(c.S.detectedGeom.cellW,40.1);assert.equal(c.S.detectedGeom.cellH,40.1);
  c.S.scale=.5;c.el.unitCellSize.value='40.25';c.el.unitCellSize.handlers.change();
  assert.equal(c.el.unitCellSize.value,'40.3');assert.equal(c.S.detectedGeom.cellW,20.15);
});
test('边长为空或无效时不替换有效格距',()=>{
  const c=setup();c.drag(.3,.4,.28,.36);
  for(const value of ['', '0', '-1', '0.1', '1001']) {
    c.el.unitCellSize.value=value;c.el.unitCellSize.handlers.change();
    assert.equal(c.S.detectedGeom.cellW,40);
  }
});

test('5×5 和 10×10 校准按格数均分，支持反向与缩放',()=>{
  for(const span of [5,10]) for(const scale of [1,2]) {
    const c=setup(1000*scale,500*scale);c.el.unitCellSpan.value=String(span);
    c.drag(.6,.9,.6-.02*span,.9-.04*span);
    assert.equal(c.el.unitCellSize.value,'40.0');
    assert.equal(c.el.cols.value,50);assert.equal(c.el.rows.value,25);
  }
});
test('多格校准降低相同拖动误差对单位格边长的影响',()=>{
  const one=setup();one.drag(.1,.1,.121,.14);
  const ten=setup();ten.el.unitCellSpan.value='10';ten.drag(.1,.1,.301,.5);
  assert.equal(one.el.unitCellSize.value,'42.0');
  assert.equal(ten.el.unitCellSize.value,'40.2');
});

test('框选中双指接管缩放，抬起一指后继续平移且不提交选区',()=>{
  const c=setup(), v=c.el.gridSetupViewport;
  c.el.selectUnitCellBtn.handlers.click();
  c.pointer('pointerdown',1,.2,.2);
  c.pointer('pointermove',1,.25,.3);
  assert.equal(c.el.unitCellBox.hidden,false);
  c.pointer('pointerdown',2,.45,.3);
  assert.equal(c.unitCellDrag,null);
  assert.equal(c.el.unitCellBox.hidden,true);
  assert.equal(c.unitCellSelection,true);
  c.pointer('pointermove',2,.55,.3);
  assert.equal(c.el.zoom.value,15);
  c.pointer('pointerup',2,.55,.3);
  const left=v.scrollLeft;
  c.pointer('pointermove',1,.3,.3);
  assert.equal(v.scrollLeft,left-50);
  c.pointer('pointerup',1,.3,.3);
  assert.equal(c.applied,undefined);
  assert.equal(v.captures.size,0);
  // A fresh gesture can select normally after both fingers lift.
  c.pointer('pointerdown',3,.3,.4);
  c.pointer('pointerup',3,.28,.36);
  assert.equal(c.el.unitCellSize.value,'40.0');
});

test('触控笔框选忽略手掌触点；先落手指再落笔也由笔接管',()=>{
  for(const palmFirst of [false,true]) {
    const c=setup(); c.el.selectUnitCellBtn.handlers.click();
    if(palmFirst) c.pointer('pointerdown',2,.6,.6);
    c.pointer('pointerdown',1,.3,.4,'pen');
    if(!palmFirst) c.pointer('pointerdown',2,.6,.6);
    c.pointer('pointermove',2,.8,.8);
    c.pointer('pointermove',1,.28,.36,'pen');
    assert.equal(c.el.zoom.value,10);
    assert.equal(c.el.gridSetupViewport.scrollLeft,0);
    c.pointer('pointerup',1,.28,.36,'pen');
    c.pointer('pointerup',2,.8,.8);
    assert.equal(c.el.unitCellSize.value,'40.0');
    assert.equal(c.el.gridSetupViewport.captures.size,0);
  }
});

test('触控笔、鼠标和手指均可框选，中断与关闭后不会提交残留选区',()=>{
  for(const input of ['pen','mouse','touch']) for(const end of ['pointercancel','lostpointercapture','close']) {
    const c=setup(); c.el.selectUnitCellBtn.handlers.click();
    c.pointer('pointerdown',1,.3,.4,input);
    c.pointer('pointermove',1,.28,.36,input);
    if(end==='close') {c.cancelUnitCellSelection();c.el.gridSetupDialog.handlers.close();}
    else c.pointer(end,1,.28,.36,input);
    c.pointer('pointerup',1,.28,.36,input);
    assert.equal(c.applied,undefined);
    assert.equal(c.unitCellDrag,null);
    assert.equal(c.el.gridSetupViewport.captures.size,0);
  }
});

test('取消框选后单指平移；从画布空白处起手不框选',()=>{
  for(const selecting of [false,true]) {
    const c=setup(); if(selecting) c.el.selectUnitCellBtn.handlers.click();
    c.pointer('pointerdown',1,.5,.5,'touch',c.el.gridSetupViewport);
    c.pointer('pointermove',1,.4,.4);
    c.pointer('pointerup',1,.4,.4);
    assert.equal(c.el.gridSetupViewport.scrollLeft,100);
    assert.equal(c.el.gridSetupViewport.scrollTop,50);
    assert.equal(c.applied,undefined);
  }
});
