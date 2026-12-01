const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=__dirname,clone=x=>JSON.parse(JSON.stringify(x)),report=[];
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),staff=url.pathname==='/staff';let file=staff?'index.html':url.pathname==='/'?'index.html':url.pathname.slice(1);if(file.includes('..')){res.statusCode=403;return res.end();}const target=path.join(root,file);if(!fs.existsSync(target)||!fs.statSync(target).isFile()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(target));});
const csv=rows=>rows.map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
function workbook(rows){return execFileSync('python3',['-c',`import sys,json,zipfile,io,html
rows=json.load(sys.stdin);out=io.BytesIO()
def cell(v,r,c):
 ref=chr(65+c)+str(r+1)
 return '<c r="'+ref+'"><v>'+str(v)+'</v></c>' if isinstance(v,(int,float)) else '<c r="'+ref+'" t="inlineStr"><is><t>'+html.escape(str(v))+'</t></is></c>'
sheet='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+''.join('<row r="'+str(r+1)+'">'+''.join(cell(v,r,c) for c,v in enumerate(row))+'</row>' for r,row in enumerate(rows))+'</sheetData></worksheet>'
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('xl/worksheets/sheet1.xml',sheet)
sys.stdout.buffer.write(out.getvalue())`],{input:JSON.stringify(rows)});}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
 const site='http://127.0.0.1:'+server.address().port;
 let row={data:null,version:0},mode='normal',role='management',writes=0;
 const errors=[],unexpected=[];report.push=(...items)=>{console.log(items.join("\n"));return Array.prototype.push.apply(report,items);};
 async function device({staff=false,mobile=false,zone='America/Denver'}={}){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,colorScheme:'dark',timezoneId:zone,acceptDownloads:true});
  await context.addInitScript(()=>{window.setInterval=fn=>(window.__poll=fn,0);localStorage.setItem('bakery5','{"backup":"retained"}');});
  await context.route('**/app-config.js',r=>r.fulfill({contentType:'text/javascript',body:staff?"window.ERP_CONFIG={accessMode:'staff'};":"window.ERP_CONFIG={accessMode:'testing'};"}));
  await context.route('https://tzrumhqtimdrytqqhclc.supabase.co/**',async route=>{
   const request=route.request(),url=request.url();
   let result;
   if(url.includes('/auth/v1/token'))result={access_token:'test-access',refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{email:'manager@example.test'}};
   else if(url.includes('/auth/v1/logout'))result={};
   else if(url.includes('/erp_members?'))result=[{role}];
   else if(url.includes('/erp_preview_state?')||url.includes('/erp_state?')){if(mode==='stale_read'){mode='normal';result=[{data:clone(initial),version:0}];}else result=[row];}
   else if(url.includes('/rpc/erp_preview_save')||url.includes('/rpc/erp_save')){
    const body=request.postDataJSON();writes++;
    if(mode==='fail'){mode='normal';return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'Test database unavailable'})});}
    if(mode==='conflict'){mode='normal';row.version++;}
    if(body.p_version!==row.version)return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({message:'ERP_CONFLICT: Another device saved first.'})});
    row={data:clone(body.p_data),version:row.version+1};result=row;
   }else{unexpected.push(url);return route.abort();}
   await route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(site+(staff?'/staff':'/'));return page;
 }
 async function saved(page){await page.locator('#previewStatus,#cloudStatus').filter({hasText:/All changes saved online/}).waitFor();}
 async function plan(page,week='2026-11-23',section='Week 1'){await page.locator('#nav').getByRole('button',{name:'Weekly plan',exact:true}).click();await page.locator('#planWeek').fill(week);await page.locator('#planWeek').press('Tab');await page.locator('.productionTabs').getByRole('button',{name:section,exact:true}).click();}
 async function addTask(page,name,section,day='Wed'){if(section)await page.locator('.productionTabs').getByRole('button',{name:section,exact:true}).click();await page.getByRole('button',{name:'+ Add item',exact:true}).click();await page.locator('#planAddKind').selectOption('task');await page.locator('#planAddTask').fill(name);await page.locator('#planAddDay').selectOption(day);await page.locator('#planAddBatches').fill('3');await page.getByRole('button',{name:'Save item',exact:true}).click();await saved(page);await page.locator('#erpFeatureDialog').waitFor({state:'hidden'});}
 async function openImport(page,rows,{filename='counts.csv',buffer=null}={}){await page.locator('#nav').getByRole('button',{name:'Inventory',exact:true}).click();await page.getByRole('button',{name:'Import inventory from Excel',exact:true}).click();await page.locator('#inventoryActor').fill('Inventory Tester');await page.locator('#inventoryUpload').setInputFiles({name:filename,mimeType:filename.endsWith('.xlsx')?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv',buffer:buffer||Buffer.from(csv(rows))});await page.locator('#inventoryPreview').filter({hasNotText:'Reading and validating…'}).waitFor();}
 async function confirmImport(page){page.once('dialog',d=>d.accept());await page.locator('#confirmInventoryImport').click();await saved(page);await page.locator('#erpFeatureDialog').waitFor({state:'hidden'});}

 const page=await device();await page.getByRole('button',{name:'Start with the sample catalog and records'}).click();await saved(page);const initial=clone(row.data);
 await page.evaluate(()=>{salesMonth='2026-10';S.salesEntryMonth='2026-10';});
 const products=await page.evaluate(()=>S.items.filter(i=>!i.archived).slice(0,2).map(i=>({id:i.id,name:i.name}))),a=products[0],b=products[1];
 function multiWorkbook(sheets){return execFileSync('python3',['-c',`import json,sys,io,zipfile,html
sheets=json.load(sys.stdin);out=io.BytesIO()
def cell(v,r,c):
 col='';c+=1
 while c: c,n=divmod(c-1,26);col=chr(65+n)+col
 ref=col+str(r+1)
 if v is None:return ''
 return '<c r="'+ref+'"><v>'+str(v)+'</v></c>' if isinstance(v,(int,float)) else '<c r="'+ref+'" t="inlineStr"><is><t>'+html.escape(str(v))+'</t></is></c>'
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+''.join('<sheet name="'+html.escape(s['name'])+'" sheetId="'+str(i+1)+'" r:id="rId'+str(i+1)+'"/>' for i,s in enumerate(sheets))+'</sheets></workbook>')
 z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+''.join('<Relationship Id="rId'+str(i+1)+'" Target="/xl/worksheets/sheet'+str(i+1)+'.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/>' for i in range(len(sheets)))+'</Relationships>')
 for i,s in enumerate(sheets):z.writestr('xl/worksheets/sheet'+str(i+1)+'.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+''.join('<row r="'+str(r+1)+'">'+''.join(cell(v,r,c) for c,v in enumerate(row))+'</row>' for r,row in enumerate(s['rows']))+'</sheetData></worksheet>')
sys.stdout.buffer.write(out.getvalue())`],{input:JSON.stringify(sheets)});}
 const inventoryFixture=multiWorkbook([{name:'Example Oct 2026',rows:[['Product','Inventory'],[a.name,777],[b.name,777]]},{name:'Oct 2026',rows:[['Product','Inventory'],[a.name,100],[b.name,100]]},{name:'Nov 2026',rows:[['Product','Inventory'],[a.name,15],[b.name,25]]}]);
 const inventoryBuffer=process.env.ERP_INVENTORY_FILE?fs.readFileSync(process.env.ERP_INVENTORY_FILE):inventoryFixture;
 const txBefore=clone(row.data.tx),salesBefore=clone(row.data.sales);
 await openImport(page,[],{filename:'Monthly Inventory.xlsx',buffer:inventoryBuffer});assert.equal(await page.locator('#inventoryWorksheet').inputValue(),'Oct 2026');assert.equal(await page.locator('#inventoryImportMonth').inputValue(),'2026-10');assert.equal(await page.locator('#inventoryApplyCurrent').isChecked(),false);
 const rows=await page.locator('#inventoryPreview tbody tr').count();assert.equal(rows,process.env.ERP_INVENTORY_FILE?142:2);assert.equal(await page.locator('#inventoryPreview tbody tr').filter({hasText:'not found'}).count(),0);await confirmImport(page);assert.deepEqual(row.data.tx,txBefore);assert.deepEqual(row.data.sales,salesBefore);assert.equal(Object.keys(row.data.inventoryMonths['2026-10'].counts).length,rows);for(const n of Object.values(row.data.inventoryMonths['2026-10'].counts))assert.equal(n,100);assert.equal(await page.locator('#inventoryMonthView').inputValue(),'2026-10');assert.equal(await page.evaluate(id=>ERPProductionUI.model(id).onHand,a.id),100);
 console.log(`October inventory: selected Oct tab, ${rows} column-B counts exact, month retained, today's transactions and existing sales preserved.`);
 await page.reload();await saved(page);await page.locator('#nav').getByRole('button',{name:'Inventory',exact:true}).click();assert.equal(await page.locator('#inventoryMonthView').inputValue(),'2026-10');await page.locator('#inventoryMonthView').selectOption('');assert((await page.locator('#v').innerText()).includes('Inventory · all products'));
 await openImport(page,[],{filename:'Monthly Inventory.xlsx',buffer:inventoryFixture});await page.locator('#inventoryWorksheet').selectOption('Nov 2026');await page.waitForFunction(()=>document.getElementById('inventoryImportMonth').value==='2026-11');await confirmImport(page);assert.equal(row.data.inventoryMonths['2026-10'].counts[a.id],100);assert.equal(row.data.inventoryMonths['2026-11'].counts[a.id],15);assert.deepEqual(row.data.tx,txBefore);
 console.log('Future upload selects November, keeps October, and preserves current on-hand unless explicitly selected.');
 await page.evaluate(()=>{salesMonth='2026-10';selectTab('Sales & Forecast');});
 const blankSales=multiWorkbook([{name:'January 2026',rows:[['Bakery Sales History | January'],[],[],['Product','Quantity Sold'],[a.name,999]]},{name:'October',rows:[['Bakery Sales History | October'],[],[],['Product','Quantity Sold'],[a.name,null],[b.name,null],['Total',0]]}]);
 const blankBuffer=process.env.ERP_SALES_FILE?fs.readFileSync(process.env.ERP_SALES_FILE):blankSales;
 await page.locator('#salesFile').setInputFiles({name:'Sales History.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:blankBuffer});await page.locator('#confirmMonthlySales').waitFor();assert.equal(await page.locator('#monthlySalesSheet').inputValue(),'October');assert.equal(await page.locator('#monthlySalesPeriod').inputValue(),'2026-10');assert(await page.locator('#confirmMonthlySales').isDisabled());assert((await page.locator('#monthlySalesPreview').innerText()).includes('no filled sales quantities'));assert.deepEqual(row.data.sales,salesBefore);await page.getByRole('button',{name:'Close',exact:true}).click();
 console.log('Actual/representative sales template: correct October sheet, blank column B detected, no zero overwrite and no data write.');
 const populated=multiWorkbook([{name:'January 2026',rows:[['Product','Quantity Sold'],[a.name,999]]},{name:'October',rows:[['Bakery Sales History | October'],[],[],['Product','Quantity Sold'],[a.name,123],[b.name,0],['Unfilled Other Product',null],['Total',123]]}]);
 await page.locator('#salesFile').setInputFiles({name:'Sales History.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:populated});await page.locator('#confirmMonthlySales:enabled').waitFor();await page.locator('#confirmMonthlySales').click();await page.locator('#monthlySalesDialog').waitFor({state:'hidden'});await saved(page);const savedSales=row.data.sales.filter(x=>x.period==='2026-10'&&x.mode==='month');assert.equal(savedSales.find(x=>x.item===a.id).units,123);assert.equal(savedSales.find(x=>x.item===b.id).units,0);assert.equal(await page.locator('#salesqty_'+a.id).inputValue(),'123');assert.equal(await page.evaluate(id=>ERPProductionUI.model(id).net,a.id),85);assert.equal(await page.locator('#salesqty_'+b.id).inputValue(),'0');
 await page.reload();await saved(page);await page.locator('#nav').getByRole('button',{name:'Sales & Forecast',exact:true}).click();assert.equal(await page.locator('#salesqty_'+a.id).inputValue(),'123');
 const unknown=multiWorkbook([{name:'October',rows:[['Product','Quantity Sold'],['Unknown Alias For '+a.name,70]]}]);await page.locator('#salesFile').setInputFiles({name:'Alias.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:unknown});await page.locator('#confirmMonthlySales:disabled').waitFor();await page.locator('#monthlySalesPreview select').selectOption(String(a.id));await page.locator('#confirmMonthlySales:enabled').click();await page.locator('#monthlySalesDialog').waitFor({state:'hidden'});await saved(page);assert.equal(row.data.salesImportAliases[('Unknown Alias For '+a.name).toLowerCase().replace(/[^a-z0-9]/g,'')],a.id);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);console.log('Filled column B values, explicit zero, month isolation, downstream forecast, reload persistence and reusable name mapping passed.');await browser.close();server.close();
})().catch(error=>{console.error(error);server.close();process.exit(1);});
