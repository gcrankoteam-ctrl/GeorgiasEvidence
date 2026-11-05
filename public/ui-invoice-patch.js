/* Interface changes only. Data, permissions and record updates remain owned
   by the existing app. This file contains no workbook identifiers or records. */
(function applyInvoiceInterface(){
  if(window.__invoiceInterfaceApplied)return;
  window.__invoiceInterfaceApplied=true;
// Match the register's explicit workflow status. An unclaimed invoice must
// not also appear in To pay. These predicates never update a sheet record.
function invoiceMatchesStatus(invoice,filter){
 const status=String(invoice.status||'').trim().toLowerCase();
 const paid=invoice.paid===true||status==='paid';
 if(filter==='all')return true;
 if(filter==='paid')return paid;
 return !paid&&status===filter;
}
if(typeof window.invoiceMatchesStatus==='function')window.invoiceMatchesStatus=invoiceMatchesStatus;
// Parse dates explicitly in Australian day/month order. Missing or invalid
// dates remain visible for review instead of silently discarding an invoice.
function invoiceDateKey(invoice){
 const text=String(invoice.dateKey||invoice.date||'').trim();
 let parts=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/),year,month,day;
 if(parts){[,year,month,day]=parts;}
 else if((parts=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))){[,day,month,year]=parts;}
 else if((parts=text.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/))){
  day=parts[1];year=parts[3];month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(parts[2].slice(0,3).toLowerCase())+1;
 }
 if(!year||!month||!day)return '';
 const date=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)));
 if(date.getUTCFullYear()!==Number(year)||date.getUTCMonth()+1!==Number(month)||date.getUTCDate()!==Number(day))return '';
 return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
// Distinct sheet rows remain distinct, even when their visible values match.
// Suppress only a repeated copy of the same row with the same invoice fields.
// Apply the date cutoff before lists and totals are calculated. This does not
// change the workbook or the funding figures supplied by the workbook.
function uniqueInvoiceDisplayRows(rows){
 const seen=new Set(),today=melbourneToday();
 return (rows||[]).filter(invoice=>{
  const date=invoiceDateKey(invoice);if(date&&date>today)return false;
  const row=Number(invoice.row);
  if(!Number.isInteger(row)||row<2)return true;
  const key=JSON.stringify([row,...['provider','invoice','date','amount','status','paid','claimId','claim','allocation','url','claimUrl','support','goals'].map(field=>invoice[field]??null)]);
  if(seen.has(key))return false;
  seen.add(key);return true;
 });
}
if(typeof window.uniqueInvoiceDisplayRows==='function')window.uniqueInvoiceDisplayRows=uniqueInvoiceDisplayRows;
// Read the same complete register as Invoice history. The selected month's
// invoices and the separate queue snapshot must not hide older open records.
function queueHistorySource(){
 if(monthSourceData)return Array.isArray(monthSourceData.invoices)?monthSourceData.invoices:null;
 return Array.isArray(data?.invoices)?data.invoices:null;
}
function invoiceAmountCents(value){
 if(typeof value==='number')return Number.isFinite(value)?Math.round(value*100):null;
 let text=String(value??'').trim().replace(/^(?:AUD\s*)?\$\s*/i,'').replace(/,/g,'');
 if(/^\(\d+(?:\.\d{1,2})?\)$/.test(text))text='-'+text.slice(1,-1);
 return /^-?\d+(?:\.\d{1,2})?$/.test(text)?Math.round(Number(text)*100):null;
}
let invoiceRequests=0,invoiceRefreshFailed=false,invoiceCheckRunning=false,lastInvoiceCheckMessage='';
function invoiceLoadedLabel(){
 const raw=monthSourceData?.loadedAt||data?.loadedAt;
 const date=raw?new Date(raw):null;
 return date&&Number.isFinite(date.getTime())?date.toLocaleString('en-AU',{timeZone:'Australia/Melbourne'}):'';
}
function updateInvoiceStatus(){
 if((view!=='finances'&&view!=='invoicehistory')||!data?.financeUnlocked)return;
 const source=queueHistorySource(),loaded=source!==null,time=invoiceLoadedLabel();
 const loading=invoiceRequests>0||fullDataLoading||journalLoading;
 const foot=document.getElementById('foot');
 if(foot){
  const saved=loaded?(time?'Showing invoice records loaded '+time+'.':'Showing previously loaded invoice records.'):'Invoice records have not loaded.';
  foot.textContent=exampleMode?'Example invoice records.':loading?'Refreshing invoice records. '+saved:invoiceRefreshFailed?'Invoice refresh failed. '+saved:loaded?(time?'Invoice records loaded from the sheet at '+time+'. Refresh to load changes.':'Showing invoice records returned by the sheet. Refresh to load changes.'):'Invoice records were not returned by the sheet. Refresh from sheet to try again.';
 }
 const result=document.getElementById('invoice-check-result');
 if(result&&(invoiceCheckRunning||lastInvoiceCheckMessage))result.textContent=invoiceCheckRunning?'Checking email for invoices.':'Last email check. '+lastInvoiceCheckMessage;
 const button=document.getElementById('invoice-check-button');
 if(button)button.disabled=invoiceCheckRunning;
 document.querySelectorAll('#invoice-register button[onclick="refresh()"]')?.forEach(button=>button.disabled=loading);
}
// Observe only existing requests. Never initiate an import, poll, or save.
// Keep the last import response after refresh replaces the finance markup.
if(window.google?.script?.run){
 const base=window.google.script.run;
 const observe=(success,failure)=>new Proxy({}, {get(_,name){
  if(name==='withSuccessHandler')return fn=>observe(fn,failure);
  if(name==='withFailureHandler')return fn=>observe(success,fn);
  return (...args)=>{
   const read=name==='SUPPORT_APP_data',check=name==='SUPPORT_APP_checkForInvoices';
   if(read){invoiceRequests++;invoiceRefreshFailed=false;}
   if(check){invoiceCheckRunning=true;lastInvoiceCheckMessage='';}
   if(read||check)updateInvoiceStatus();
   const finish=(failed,value)=>{
    if(read){invoiceRequests=Math.max(0,invoiceRequests-1);invoiceRefreshFailed=failed;}
    if(check){invoiceCheckRunning=false;lastInvoiceCheckMessage=String(value?.message||(failed?'The email check could not be confirmed.':'No import result was returned.'));}
    try{const handler=failed?failure:success;if(handler)return handler(value);}
    finally{if(read||check)updateInvoiceStatus();}
   };
   return base.withSuccessHandler(value=>finish(false,value)).withFailureHandler(error=>finish(true,error))[name](...args);
  };
 }});
 window.google.script.run=observe();
}
function queuePanel(label,total,items,filter){
 const source=queueHistorySource(),loaded=source!==null;
 // Reuse Invoice history's duplicate handling and status rules.
 const rows=loaded?uniqueInvoiceDisplayRows(source).filter(invoice=>invoiceMatchesStatus(invoice,filter)):[];
 const pay=filter==='to be paid',kind=pay?'pay':'claim';
 const amounts=rows.map(item=>invoiceAmountCents(item.amount));
 const complete=amounts.every(amount=>amount!==null);
 const amount=complete?(amounts.reduce((sum,value)=>sum+value,0)/100).toLocaleString('en-AU',{style:'currency',currency:'AUD'}):'Total incomplete';
 const columns=[['date','Date'],['provider','Provider'],['invoice','Invoice'],['amount','Amount'],...(pay?[['claim','Claim ID'],['paid','Paid']]:[])];
 return `<section id="queue-${kind}" class="sheet-queue" aria-labelledby="queue-${kind}-heading">
 <div class="queue-title"><h3 id="queue-${kind}-heading">${label}</h3><div class="queue-totals"><span>${loaded?rows.length+' '+(rows.length===1?'invoice':'invoices'):'Not loaded'}</span>${loaded?`<strong>${amount}</strong>`:''}</div></div>
 <div class="table-wrap"><table class="rows sheet-queue-table" role="table"><caption class="sr-only">${label} invoices</caption>
 <colgroup>${columns.map(([key])=>`<col class="queue-col-${key}">`).join('')}</colgroup>
 <thead role="rowgroup"><tr role="row">${columns.map(([key,title])=>`<th role="columnheader" scope="col" class="queue-${key}">${title}</th>`).join('')}</tr></thead>
 <tbody role="rowgroup">${rows.map(n=>{
  // Keep the canonical row identity, even when two invoices share a filename.
  // The existing payment handler must resolve to this exact register record.
  const invoice=n,row=Number(invoice.row);
  const editable=Number.isInteger(row)&&row>=2&&source.find(record=>record.row===row)===invoice;
  const claim=invoice.claimId||'Not recorded';
  const file=String(n.invoice||'Invoice'),url=invoice?.url||'';
  const fileLabel=`<span class="invoice-file" title="${esc(file)}">${esc(file)}</span>`;
  const invoiceMarkup=/^https:[/][/]/i.test(url)?`<a class="invoice-file-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(file)}">${fileLabel}</a>`:fileLabel;
  return `<tr role="row"><td role="cell" class="queue-date" title="${esc(n.date)}">${esc(n.date)}</td><td role="cell" class="queue-provider" title="${esc(n.provider)}">${esc(n.provider)}</td><td role="cell" class="queue-invoice">${invoiceMarkup}</td><td role="cell" class="queue-amount" title="${esc(n.amount)}">${esc(String(n.amount??'').trim()||'Not recorded')}</td>${pay?`<td role="cell" class="queue-claim" title="${esc(claim)}">${invoice.claimId&&/^https:[/][/]/i.test(invoice.claimUrl||'')?`<a href="${esc(invoice.claimUrl)}" target="_blank" rel="noopener noreferrer">${esc(invoice.claimId)}</a>`:esc(claim)}</td><td role="cell" class="queue-paid"><label class="queue-paid-control"><input class="invoice-paid-checkbox" type="checkbox" aria-label="Mark ${esc(n.provider)} invoice ${esc(n.invoice)} as paid" ${invoice?.paid?'checked':''} ${editable?'':'disabled'} ${editable?`onchange="setInvoicePaid(${row},this)"`:''}></label></td>`:''}</tr>`;
 }).join('')||`<tr role="row"><td role="cell" class="queue-empty" colspan="${columns.length}">${loaded?'No items in this queue.':'Invoice history has not loaded. Refresh from sheet to try again.'}</td></tr>`}</tbody></table></div>
 </section>`;
}
  if(typeof window.queuePanel==='function')window.queuePanel=queuePanel;
  if(typeof window.finances==='function'){
    const originalFinances=window.finances;
    window.finances=function(){
      const result=originalFinances.apply(this,arguments);
      const register=document.getElementById('invoice-register');
      updateInvoiceStatus();
      if(!register)return result;
      register.querySelector('.invoice-load-summary')?.remove();
      if(queueHistorySource()===null){
        const count=register.querySelector('.invoice-register-actions .tag');
        if(count)count.textContent='Not loaded';
        const empty=register.querySelector('.empty');
        if(empty)empty.textContent='Invoice records have not loaded. Refresh from sheet to try again.';
      }
      register.querySelectorAll('tbody tr').forEach(row=>{
        Array.from(row.cells).forEach(field=>{
          if(!field.querySelector('input'))field.title=field.textContent.trim();
        });
        const cell=row.cells[2];
        if(!cell)return;
        const link=cell.querySelector('a');
        const target=link||cell;
        target.title=target.textContent.trim();
        if(link)link.classList.add('invoice-file-link');
        if(!target.querySelector('.invoice-file')){
          const label=document.createElement('span');
          label.className='invoice-file';
          while(target.firstChild)label.appendChild(target.firstChild);
          target.appendChild(label);
        }
      });
      return result;
    };
  }
  // Remove only the initial placeholder. Real page headings still come from
  // the existing router, and the connection message remains unchanged.
  const title=document.getElementById('title');
  if(title?.textContent.trim()==='Your day, at a glance.')title.textContent='';
})();


