import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname,resolve,sep } from 'node:path'
const root=resolve(process.argv[2]||'dist')
const server=createServer(async(req,res)=>{
  const file=resolve(root,'.'+(req.url==='/'?'/index.html':req.url))
  if (!file.startsWith(root+sep)) return res.writeHead(403).end()
  try {
    const data=await readFile(file)
    res.writeHead(200,{'Content-Type':{'.js':'text/javascript','.css':'text/css','.html':'text/html'}[extname(file)]||'application/octet-stream','Content-Length':data.length})
    res.end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=metal','--ignore-gpu-blocklist']})
try {
 for(let i=0;i<3;i++){
  const page=await browser.newPage({viewport:{width:1200,height:720}})
  page.on('pageerror',console.error)
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())})
  const session=await page.context().newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:1250000,uploadThroughput:625000})
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>document.body.hasAttribute('data-ready'))
  console.log(i,'ready ms',await page.evaluate(()=>Math.round(performance.now())))
  await page.mouse.click(600,317)
  await page.waitForFunction(()=>window.inspectSun().diving)
  console.log(i,'dive ms',await page.evaluate(()=>Math.round(performance.now())))
  await page.close()
 }
} finally {await browser.close();server.close()}
