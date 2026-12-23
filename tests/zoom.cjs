const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const state={revision:0,branding:0,score:{sets:[0,0],games:[0,0],server:0,finished:[]},
 names:['Ece','Deniz'],title:'Kort Finalleri',court:'Kort 1',labels:['0','0'],remaining:0};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({screen:{width:1920,height:1080},viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('http://localhost:3030/**',route=>{
   const p=new URL(route.request().url()).pathname;
   if(p==='/state')return route.fulfill({json:state});
   if(p==='/logos')return route.fulfill({json:['','']});
   if(p==='/panel')return route.fulfill({json:[]});
   const file={'/':'index.html','/app.js':'app.js','/style.css':'style.css'}[p];
   return file?route.fulfill({path:path.resolve('web',file)}):route.abort();
  });
  const base='http://localhost:3030/';
  await page.goto(base);
  await page.waitForSelector('.person.serving');
  const box=()=>page.locator('#scoreboard').boundingBox();
  async function checkFit(){
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   const b=await box(),stage=await page.locator('#stage').boundingBox();
   assert.ok(b.x>=stage.x-1 && b.y>=stage.y-1);
   assert.ok(b.width<=stage.width+1 && b.height<=stage.height+1);
   assert.ok(Math.abs(b.x+b.width/2-stage.x-stage.width/2)<1);
   assert.ok(Math.abs(b.y+b.height/2-stage.y-stage.height/2)<1);
   assert.ok(await page.locator('#fit').isVisible());
   return b;
  }
  for(const [width,height] of [[1920,1080],[1024,768],[1366,480],[390,844]]){
   await page.setViewportSize({width,height});
   const initial=await checkFit();
   for(const percent of [50,83,125,150]){
    await page.locator('#zoom').fill(String(percent));
    const b=await box();
    for(const axis of ['width','height'])assert.ok(Math.abs(b[axis]/initial[axis]-percent/100)<0.002);
   }
   await page.click('#fit');
   await checkFit();
   console.log('PASS fit and proportional zoom',width,height);
  }
  await page.locator('#zoom').fill('79');
  await page.reload();
  await page.waitForSelector('.person.serving');
  assert.equal(await page.locator('#zoom').inputValue(),'79');
  await page.click('#full');
  await page.waitForFunction(()=>Boolean(document.fullscreenElement),null,{timeout:4000});
  await checkFit();
  await page.goto(base+'#test');
  await page.reload();
  await page.waitForSelector('body.ref');
  assert.equal(await page.locator('#zoomBar').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS saved zoom, fullscreen and referee isolation');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
