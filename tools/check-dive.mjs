import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=metal','--ignore-gpu-blocklist']})
const live=process.argv.includes('--live')
const url=live?'https://a-hole-in-the-sun.vercel.app/':pathToFileURL('A Hole in the Sun - Eye Cut.html').href
try{
 await Promise.all([false,true].map(async mobile=>{
 const width=mobile?390:1200,height=mobile?844:720
 const p=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url,{waitUntil:'domcontentloaded'})
 await p.waitForSelector('body[data-ready]',{state:'attached'})
 const state=()=>p.evaluate(()=>window.inspectSun())
 assert.equal((await state()).diving,false)
 const x=width/2,y=Math.round(height*.44)
 const tap=async(a,b)=>mobile?p.touchscreen.tap(a,b):p.mouse.click(a,b)
 const guide=await p.locator('#guide').innerText()
 assert.match(guide,/dive/)
 await tap(width*.13,y)
 assert.equal((await state()).movie,null)
 if(mobile){
 const c=await p.context().newCDPSession(p)
 const send=(type,...pts)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))})
 await send('touchStart',[x,y])
 await send('touchMove',[x+52,y])
 await send('touchMove',[x,y])
 await send('touchEnd')
 assert.equal((await state()).movie,null)
 await send('touchStart',[x-35,y],[x+35,y])
 await send('touchMove',[x-48,y],[x+48,y])
 await send('touchEnd')
 assert.equal((await state()).movie,null)
 }else{
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+95,y-45,{steps:5})
 await p.waitForFunction(()=>window.inspectSun().pressed>.04)
 await p.mouse.move(x,y);await p.mouse.up()
 assert.equal((await state()).movie,null)
 await p.mouse.click(x,y,{button:'right'})
 assert.equal((await state()).movie,null)
 }
 await tap(x,y)
 await p.waitForFunction(()=>window.inspectSun().diving,{},{timeout:4000})
 await p.waitForFunction(()=>window.inspectSun().movie>=4.35)
 await p.screenshot({path:'output/dive/'+(live?'prod':'local')+width+'.jpg'})
 console.log(width,'dive', (await state()).movie)
 if(mobile)await tap(x,y)
 else await p.waitForFunction(()=>window.inspectSun().movie===null,{},{timeout:20000})
 assert.equal((await state()).movie,null)
 await p.locator('#study').click();await p.locator('#freeze').click()
 assert.equal((await state()).resting,true)
 await p.keyboard.press('Escape')
 await p.locator('#reel').click()
 assert.equal((await state()).diving,false)
 assert.notEqual((await state()).movie,null)
 await p.keyboard.press('Escape')
 assert.deepEqual(errors,[])
 console.log('PASS',width,guide)
 await p.close()
 }))
}finally{await browser.close()}
