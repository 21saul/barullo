const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({channel:'msedge', args:['--allow-file-access-from-files']}); const p = await (await b.newContext({viewport:{width:1440,height:800}})).newPage();
await p.goto('file:///'+process.argv[2]+'/'+process.argv[3]); await p.waitForTimeout(2500); await p.screenshot({path:process.argv[2]+'/'+process.argv[3].replace('.html','.jpg'),quality:82,type:'jpeg'}); await b.close(); })();
