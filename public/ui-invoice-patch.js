/* Interface changes only. Data, permissions and record updates remain owned
   by the existing app. This file contains no workbook identifiers or records. */
(function applyInvoiceInterface(){
  if(window.__invoiceInterfaceApplied)return;
  window.__invoiceInterfaceApplied=true;
// Read the same complete register as Invoice history. The selected month's
// invoices and the separate queue snapshot must not hide older open records.
function queueHistorySource(){
 if(Array.isArray(monthSourceData?.invoices))return monthSourceData.invoices;
 return Array.isArray(data?.invoices)?data.invoices:null;
}
function queuePanel(label,total,items,filter){
 const source=queueHistorySource(),loaded=source!==null;
 // Reuse Invoice history's duplicate handling and status rules.
 const rows=loaded?uniqueInvoiceDisplayRows(source).filter(invoice=>invoiceMatchesStatus(invoice,filter)):[];
 const pay=filter==='to be paid',kind=pay?'pay':'claim';
 const amount=rows.reduce((sum,item)=>sum+(Number(String(item.amount||'').replace(/[^0-9.-]/g,''))||0),0).toLocaleString('en-AU',{style:'currency',currency:'AUD'});
 const sourceUrl=SHEET+'#gid='+gids.finances;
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
  const claim=invoice.claimId||missingClaimLabel(invoice);
  const file=String(n.invoice||'Invoice'),url=invoice?.url||'';
  const fileLabel=`<span class="invoice-file" title="${esc(file)}">${esc(file)}</span>`;
  const invoiceMarkup=/^https:[/][/]/i.test(url)?`<a class="invoice-file-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(file)}">${fileLabel}</a>`:fileLabel;
  return `<tr role="row"><td role="cell" class="queue-date" title="${esc(n.date)}">${esc(n.date)}</td><td role="cell" class="queue-provider" title="${esc(n.provider)}">${esc(n.provider)}</td><td role="cell" class="queue-invoice">${invoiceMarkup}</td><td role="cell" class="queue-amount" title="${esc(n.amount)}">${esc(n.amount)}</td>${pay?`<td role="cell" class="queue-claim" title="${esc(claim)}">${invoice&&/^https:[/][/]/i.test(invoice.claimUrl||'')?`<a href="${esc(invoice.claimUrl)}" target="_blank" rel="noopener noreferrer">${esc(invoice.claimId)}</a>`:esc(claim)}</td><td role="cell" class="queue-paid"><label class="queue-paid-control"><input class="invoice-paid-checkbox" type="checkbox" aria-label="Mark ${esc(n.provider)} invoice ${esc(n.invoice)} as paid" ${invoice?.paid?'checked':''} ${editable?'':'disabled'} ${editable?`onchange="setInvoicePaid(${row},this)"`:''}></label></td>`:''}</tr>`;
 }).join('')||`<tr role="row"><td role="cell" class="queue-empty" colspan="${columns.length}">${loaded?'No items in this queue.':'Invoice history has not loaded. Refresh from sheet to try again.'}</td></tr>`}</tbody></table></div>
 <div class="queue-footer"><a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">View invoice register in the sheet</a>${!loaded?'<button type="button" class="button secondary" onclick="refresh()">Refresh from sheet</button>':''}</div></section>`;
}
  if(typeof window.queuePanel==='function')window.queuePanel=queuePanel;
  if(typeof window.finances==='function'){
    const originalFinances=window.finances;
    window.finances=function(){
      const result=originalFinances.apply(this,arguments);
      const register=document.getElementById('invoice-register');
      if(!register)return result;
      register.querySelector('.invoice-load-summary')?.remove();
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
