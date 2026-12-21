/* Privacy-preserving local record PDFs. The generated report never leaves the browser. */
function recordPdfWriter(width,height){
  const enc=new TextEncoder(),bytes=s=>enc.encode(s),pages=[];
  let page;
  const number=n=>Number(n.toFixed(3)).toString();
  const colour=value=>{const m=/^#([0-9a-f]{6})$/i.exec(value||'');const hex=m?m[1]:'203e4b';return [0,2,4].map(i=>number(parseInt(hex.slice(i,i+2),16)/255)).join(' ');};
  const special='€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const latin=s=>Array.from(s).map(c=>{const n=c.codePointAt(0),i=special.indexOf(c);return n>=32&&n<=126||n>=160&&n<=255?n:i>=0?128+i:63;});
  const hex=values=>values.map(n=>n.toString(16).padStart(2,'0')).join('');
  const unicode=s=>'FEFF'+Array.from({length:s.length},(_,i)=>s.charCodeAt(i).toString(16).padStart(4,'0')).join('');
  const push=s=>page.commands.push(s);
  const addPage=()=>{page={commands:[],images:[]};pages.push(page);};
  const rectangle=(x,y,w,h,fill,stroke,lineWidth=0.6)=>{push('q '+(fill?colour(fill)+' rg ':'')+(stroke?colour(stroke)+' RG '+number(lineWidth)+' w ':'')+[x,height-y-h,w,h].map(number).join(' ')+' re '+(fill&&stroke?'B':fill?'f':'S')+' Q');};
  const line=(x1,y1,x2,y2,stroke='#b8cdd2',lineWidth=0.6)=>push('q '+colour(stroke)+' RG '+number(lineWidth)+' w '+[x1,height-y1].map(number).join(' ')+' m '+[x2,height-y2].map(number).join(' ')+' l S Q');
  const circle=(x,y,r,fill,stroke)=>{const k=r*0.55228475,Y=height-y;const p=(a,b)=>number(a)+' '+number(b);push('q '+(fill?colour(fill)+' rg ':'')+(stroke?colour(stroke)+' RG 0.6 w ':'')+p(x+r,Y)+' m '+p(x+r,Y+k)+' '+p(x+k,Y+r)+' '+p(x,Y+r)+' c '+p(x-k,Y+r)+' '+p(x-r,Y+k)+' '+p(x-r,Y)+' c '+p(x-r,Y-k)+' '+p(x-k,Y-r)+' '+p(x,Y-r)+' c '+p(x+k,Y-r)+' '+p(x+r,Y-k)+' '+p(x+r,Y)+' c '+(fill&&stroke?'B':fill?'f':'S')+' Q');};
  const text=(value,x,y,size,bold=false,ink='#203e4b',invisible=false)=>{const s=String(value);if(!s)return;push('/Span << /ActualText <'+unicode(s)+'> >> BDC BT /'+(bold?'F2':'F1')+' '+number(size)+' Tf '+colour(ink)+' rg '+(invisible?'3':'0')+' Tr 1 0 0 1 '+number(x)+' '+number(height-y-size)+' Tm <'+hex(latin(s))+'> Tj ET EMC');};
  const image=(jpeg,pixelWidth,pixelHeight,x,y,w,h)=>{const name='Im'+page.images.length;page.images.push({name,jpeg,pixelWidth,pixelHeight});push('q '+[w,0,0,h,x,height-y-h].map(number).join(' ')+' cm /'+name+' Do Q');};
  const unsupported=value=>Array.from(String(value)).some(c=>c!=='?'&&latin(c)[0]===63);
  const finish=()=>{
    const objects=[null,null,null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const put=value=>{objects.push(value);return objects.length-1;};
    const stream=(value,extra='')=>[bytes('<< /Length '+value.length+' '+extra+' >>\nstream\n'),value,bytes('\nendstream')];
    const kids=[];
    for(const p of pages){
      const resources=p.images.map(i=>{const ref=put(stream(i.jpeg,'/Type /XObject /Subtype /Image /Width '+i.pixelWidth+' /Height '+i.pixelHeight+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'));return '/'+i.name+' '+ref+' 0 R';});
      const contents=put(stream(bytes(p.commands.join('\n'))));
      kids.push(put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << '+resources.join(' ')+' >> >> /Contents '+contents+' 0 R >>'));
    }
    objects[1]='<< /Type /Catalog /Pages 2 0 R >>';objects[2]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.map(id=>id+' 0 R').join(' ')+'] >>';
    const parts=[bytes('%PDF-1.4\n'),new Uint8Array([37,226,227,207,211,10])],offsets=[0];let pos=parts.reduce((n,p)=>n+p.length,0);
    const append=value=>{const b=typeof value==='string'?bytes(value):value;parts.push(b);pos+=b.length;};
    for(let i=1;i<objects.length;i++){offsets[i]=pos;append(i+' 0 obj\n');if(Array.isArray(objects[i]))objects[i].forEach(append);else append(objects[i]);append('\nendobj\n');}
    const xref=pos;append('xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  };
  const beginGroup=()=>page.commands.length;
  const fitGroup=(start,scale,left,top,contentWidth)=>{
    if(scale>=1)return;
    const dx=left+(contentWidth*(1-scale))/2-left*scale,dy=(height-top)*(1-scale);
    page.commands.splice(start,0,'q '+[scale,0,0,scale,dx,dy].map(number).join(' ')+' cm');page.commands.push('Q');
  };
  return {addPage,rectangle,line,circle,text,image,unsupported,finish,beginGroup,fitGroup};
}
export async function buildRecordPdf(report,notesPage,{reviewPack=false}={}){
  const doc=new DOMParser().parseFromString(report,'text/html');
  const width=notesPage?595.28:841.89,height=notesPage?841.89:595.28,margin=notesPage?26:32,right=width-margin;
  const pageBottom=height-39;let bottom=pageBottom,overviewMode=false;
  let top=42,appendix=false,reviewShifts=false,reviewContext=false,x=margin,usable=right-x,y=top,pages=0;
  const pdf=recordPdfWriter(width,height),measureCanvas=document.createElement('canvas'),measure=measureCanvas.getContext('2d');
  const clean=value=>String(value??'').replace(/[\u00ad\u200b\u2060\ufeff]/g,'').replace(/[\u00a0\u202f]/g,' ').replace(/\r\n?/g,'\n');
  const textWithBreaks=node=>{
    if(!node)return '';
    if(node.nodeType===3)return node.nodeValue||'';
    if(node.tagName==='BR')return '\n';
    return [...(node.childNodes||[])].map(textWithBreaks).join('');
  };
  const read=node=>clean(node?.querySelector?.('br')?textWithBreaks(node):node?.textContent||'').trim();
  const ink='#203e4b',teal='#174e5b',muted='#526d78',edge='#b8cdd2',light='#e6f1f3',stripe='#f5f8f9';
  const jpeg=canvas=>Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.96).split(',')[1]),c=>c.charCodeAt(0));
  const validColour=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#52737e';
  function length(value,size,bold){measure.font=(bold?'bold ':'')+size+'px Arial,Helvetica,sans-serif';return measure.measureText(value).width;}
  function wrap(value,max,size,bold){
    const lines=[];for(const paragraph of clean(value).split('\n')){
      let line='';const words=paragraph.split(/\s+/).filter(Boolean);
      for(const word of words){const next=line?line+' '+word:word;if(length(next,size,bold)<=max){line=next;continue;}if(line){lines.push(line);line='';}if(length(word,size,bold)<=max){line=word;continue;}let chunk='';for(const ch of word){if(chunk&&length(chunk+ch,size,bold)>max){lines.push(chunk);chunk='';}chunk+=ch;}line=chunk;}
      lines.push(line);
    }return lines.length?lines:[''];
  }
  function drawText(value,left,at,size,bold=false,colour=ink,background='#ffffff'){
    if(!value)return;
    if(pdf.unsupported(value)){
      const w=Math.max(1,length(value,size,bold)+2),h=size*1.4,c=document.createElement('canvas');c.width=Math.ceil(w*3);c.height=Math.ceil(h*3);const g=c.getContext('2d');g.scale(3,3);g.fillStyle=background;g.fillRect(0,0,w,h);g.font=(bold?'bold ':'')+size+'px Arial,Helvetica,sans-serif';g.fillStyle=colour;g.textBaseline='alphabetic';g.fillText(value,0,size);pdf.image(jpeg(c),c.width,c.height,left,at,w,h);pdf.text(value,left,at,size,bold,colour,true);
    }else pdf.text(value,left,at,size,bold,colour);
  }
  const legend=[...doc.querySelectorAll('.report-evidence-key .report-key-label')].map(node=>({text:read(node),colour:validColour(node.style.getPropertyValue('--key-colour').trim())}));
  // A note continues without an additional worker/date heading on later pages.
  function nextPage(){
    pdf.addPage();pages++;top=42;y=top;
    drawText(reviewPack?(reviewContext?'SAFEGUARDING CONTEXT':appendix?'SHIFT NOTE FORM':reviewShifts?'SUPPORT WORKER SHIFT NOTES':'NDIS PLAN REVIEW'):notesPage?(appendix?'SHIFT NOTE FORM':'SUPPORT WORKER SHIFT NOTES'):'SUPPORT AND FINANCIAL RECORDS',margin,16,8,true,teal);
    pdf.line(margin,31,right,31,edge,0.6);pdf.line(margin,height-29,right,height-29,edge,0.6);
    const footer='Page '+pages;drawText(footer,right-length(footer,8,false),height-23,8,false,muted);
  }
  function ensure(h){if(y+h>bottom&&y>top+1)nextPage();}
  function paragraph(value,opt={}){
    const size=opt.size||10,bold=!!opt.bold,left=opt.left??x,max=opt.max??(right-left),step=opt.step||size*1.42,lines=wrap(value,max,size,bold),dots=opt.dots||[],after=opt.after??4;
    if(opt.gapBefore)y+=opt.gapBefore;
    const freshHeight=bottom-top,fullHeight=Math.max(lines.length*step,Math.ceil(dots.length/2)*5.6);
    // Preserve authored line breaks and flow the remaining lines naturally.
    // Short paragraphs stay together; longer ones may cross a page with
    // at least two lines on either side whenever that is possible.
    const minHeight=Math.max(step,Math.min(lines.length,2)*step,Math.ceil(dots.length/2)*5.6);
    ensure((opt.keepTogether||lines.length<=3)&&fullHeight<=freshHeight?fullHeight:Math.min(freshHeight,minHeight));
    const dotStart=y;
    if(dots.length){const dy=5.6;for(let i=0;i<dots.length;i++)pdf.circle(right-3-(dots.length===1?0:(1-i%2)*dy),dotStart+4+Math.floor(i/2)*dy,2,validColour(dots[i]));}
    for(let i=0;i<lines.length;){
      let available=Math.floor((bottom-y)/step);if(available<1){nextPage();continue;}
      const remaining=lines.length-i;
      if(remaining>available&&remaining-available===1&&available>2)available--;
      if(remaining>available&&(available===1||remaining===3&&available===2)&&y>top+1){nextPage();continue;}
      const count=Math.min(available,remaining);for(let j=0;j<count;j++){drawText(lines[i+j],left,y,size,bold,opt.colour||ink);y+=step;}i+=count;
    }
    // Evidence markers belong to the paragraph, not a subsequent page.
    if(dots.length&&y>=dotStart&&y<dotStart+Math.ceil(dots.length/2)*5.6)y=dotStart+Math.ceil(dots.length/2)*5.6;
    y+=after;
  }
  function heading(value,level){const size=overviewMode?(level===1?19:level===2?13:level===3?11:10):(level===1?24:level===2?16:level===3?12:10.5);const lines=wrap(value,usable,size,true);ensure(lines.length*size*1.3+(level<=2?28:18));if(level<=2&&y>top)y+=overviewMode?3:5;paragraph(value,{size,bold:true,colour:teal,step:size*1.28,keepTogether:true,after:overviewMode?3:level===1?6:5});if(level===2){pdf.line(x,y-1,right,y-1,edge,0.75);y+=overviewMode?3:6;}}
  function blank(large=false){const h=large?35:17;ensure(h+2);if(large)pdf.rectangle(x,y,usable,h,null,edge);else pdf.line(x,y+h,right,y+h,edge);y+=h+6;}
  function rowCells(row){return [...row.children].filter(n=>n.tagName==='TH'||n.tagName==='TD');}
  function renderTable(table,title='',titleLevel=2){
    const rows=[...table.rows];if(!rows.length){if(title)heading(title,titleLevel);return;}
    const colCount=Math.max(...rows.map(row=>rowCells(row).reduce((n,cell)=>n+(cell.colSpan||1),0)));if(!colCount)return;
    const heads=rows.filter(r=>r.parentElement?.tagName==='THEAD'),dataRows=rows.filter(r=>r.parentElement?.tagName!=='THEAD');
    const labels=heads.length?rowCells(heads[0]).map(read):[];
    const isInvoice=colCount===11&&labels[2]==='ABN'&&labels[6]==='Claim ID',isClaims=colCount===7&&labels[0]==='Claim ID';
    const weights=isInvoice?[60,66,66,85,55,72,61,61,61,88,105]:isClaims?[86,88,105,88,88,70,95]:labels.join('|')==='Support|Goal|Risks'?[27,36.5,36.5]:Array(colCount).fill(1);
    if(!isInvoice&&!isClaims&&labels.join('|')!=='Support|Goal|Risks')for(const row of rows.slice(0,Math.min(rows.length,80))){let col=0;for(const cell of rowCells(row)){const span=cell.colSpan||1;const value=read(cell);if(span===1)weights[col]=Math.max(weights[col],Math.min(3.8,Math.sqrt(Math.max(2,value.length))/3));col+=span;}}
    const sum=weights.reduce((a,b)=>a+b,0),widths=weights.map(v=>usable*v/sum),size=colCount>=10?8.5:colCount>=7?9:9.5,step=size*1.3,pad=3.5;
    function prepare(row){let col=0;const isHead=row.parentElement?.tagName==='THEAD',isFoot=row.parentElement?.tagName==='TFOOT';return rowCells(row).map(cell=>{const start=col,span=cell.colSpan||1,left=x+widths.slice(0,col).reduce((a,b)=>a+b,0),w=widths.slice(col,col+span).reduce((a,b)=>a+b,0);col+=span;const bold=cell.tagName==='TH'||isHead||isFoot,mark=!!cell.querySelector('.report-form-mark'),align=!isHead&&/^(?:Amount|Provider paid amount|Cost)$/i.test(labels[start]||'')?'right':mark?'center':'left';return {left,w,bold,mark,align,lines:wrap(read(cell),Math.max(8,w-2*pad),size,bold)};});}
    const rowHeight=cells=>Math.max(...cells.map(c=>c.lines.length))*step+2*pad;
    function paint(cells,offset,count,head,fill){const h=count*step+pad*2,background=head?light:fill;for(const cell of cells){pdf.rectangle(cell.left,y,cell.w,h,background,edge,0.38);for(let i=0;i<count;i++){const l=cell.lines[offset+i];if(l){const left=cell.align==='right'?cell.left+cell.w-pad-length(l,size,cell.bold):cell.left+pad;drawText(l,left,y+pad+i*step,size,cell.bold,head?teal:ink,background);}}if(cell.mark&&offset===0)pdf.circle(cell.left+cell.w/2,y+h/2,3.6,null,muted);}y+=h;}
    const preparedHeads=heads.map(prepare),headerHeight=preparedHeads.reduce((n,cells)=>n+rowHeight(cells),0);
    const header=()=>{for(const cells of preparedHeads)paint(cells,0,Math.max(...cells.map(c=>c.lines.length)),true,light);};
    const fullPage=bottom-top-headerHeight,firstHeight=dataRows.length?rowHeight(prepare(dataRows[0])):0;
    if(fullPage<step+2*pad)throw Error('Table header is too tall for a PDF page');
    const titleSize=titleLevel===2?16:12,titleHeight=title?wrap(title,usable,titleSize,true).length*titleSize*1.3+24:0;
    const firstFitsWithTitle=firstHeight+titleHeight<=fullPage;
    const reserve=headerHeight+(firstFitsWithTitle?firstHeight:Math.min(firstHeight,2*step+2*pad));
    if(title){ensure(reserve+titleHeight);heading(title,titleLevel);}else ensure(reserve);
    header();
    for(let idx=0;idx<dataRows.length;idx++){const row=dataRows[idx],cells=prepare(row),total=Math.max(...cells.map(c=>c.lines.length)),fill=row.parentElement?.tagName==='TFOOT'?light:idx%2?stripe:'#ffffff';let offset=0;
      const height=total*step+2*pad,firstNeedsSplit=idx===0&&title&&!firstFitsWithTitle;
      if(height<=fullPage&&!firstNeedsSplit&&y+height>bottom){nextPage();header();}
      while(offset<total){let available=Math.floor((bottom-y-2*pad)/step);if(available<1||(available===1&&total-offset>1&&y>top+headerHeight+2)){nextPage();header();available=Math.floor((bottom-y-2*pad)/step);}if(available<1)throw Error('Table header is too tall for a PDF page');const n=Math.min(available,total-offset);paint(cells,offset,n,false,fill);offset+=n;if(offset<total){nextPage();header();}}
    }y+=11;
  }
  async function rasterSvg(node,maxWidth,maxHeight){
    const svg=node.cloneNode(true);svg.querySelectorAll('script,foreignObject,image').forEach(el=>el.remove());for(const item of [svg,...svg.querySelectorAll('*')])for(const attr of [...item.attributes])if(/^on/i.test(attr.name)||/^(?:href|xlink:href)$/i.test(attr.name)&&!attr.value.startsWith('#'))item.removeAttribute(attr.name);
    const vb=(svg.getAttribute('viewBox')||svg.getAttribute('viewbox')||'').split(/[ ,]+/).map(Number),w=vb.length===4&&vb[2]>0?vb[2]:640,h=vb.length===4&&vb[3]>0?vb[3]:240;
    svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));
    const scale=Math.min(maxWidth/w,maxHeight/h),drawWidth=w*scale,drawHeight=h*scale,canvas=document.createElement('canvas');canvas.width=Math.ceil(drawWidth*3);canvas.height=Math.ceil(drawHeight*3);
    const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));await img.decode();const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height);return {data:jpeg(canvas),pixelWidth:canvas.width,pixelHeight:canvas.height,width:drawWidth,height:drawHeight};
  }
  function svgLabels(node){return [...node.querySelectorAll('text,title')].map(read).filter(Boolean).join(' · ')||'Chart image unavailable';}
  async function renderSvg(node){try{const img=await rasterSvg(node,usable,bottom-top-35);ensure(img.height+8);pdf.image(img.data,img.pixelWidth,img.pixelHeight,x+(usable-img.width)/2,y,img.width,img.height);y+=img.height+8;}catch(error){paragraph(svgLabels(node),{size:9,colour:muted});}}
  function legendEntries(node){return [...node.querySelectorAll('.history-series-key span')].map(n=>({label:read(n),colour:validColour(n.querySelector('i')?.style.background?.match(/#[\da-f]{6}/i)?.[0]||({Spent:'#123f52',Remaining:'#0097a7',Rollover:'#27a59a',Overspent:'#d81e1e',Deficit:'#ffffff'}[read(n)]))}));}
  function svgRatio(svg){
    const vb=(svg?.getAttribute('viewBox')||svg?.getAttribute('viewbox')||'').trim().split(/[ ,]+/).map(Number);
    return vb.length===4&&vb[2]>0&&vb[3]>0?vb[2]/vb[3]:640/240;
  }
  async function renderFundingGraphs(node,title=''){
    const charts=[...node.querySelectorAll(':scope > .funding-history-chart')];
    if(!charts.length){if(title)heading(title,2);for(const child of node.childNodes)await render(child);return;}
    const gap=10,pad=7,titleSize=11,keySize=8.3,keyLine=12;
    for(let base=0;base<charts.length;base+=2){
      const row=charts.slice(base,base+2),ratios=row.map(c=>svgRatio(c.querySelector('svg')));
      const available=usable-gap*(row.length-1)-2*pad*row.length;
      const sharedHeight=Math.min(overviewMode?145:240,available/ratios.reduce((a,b)=>a+b,0));
      // Each chart gets its natural width at the shared height. Distribute
      // surplus space proportionately so the cards fill the row.
      const widths=ratios.map(r=>2*pad+available*r/ratios.reduce((a,b)=>a+b,0));
      const cards=await Promise.all(row.map(async(chart,i)=>{
        const w=widths[i],svg=chart.querySelector('svg'),titles=wrap(read(chart.querySelector('h3')),w-2*pad,titleSize,true);
        let keys=[[]],used=0;
        for(const item of legendEntries(chart)){
          const ww=length(item.label,keySize,false)+16;
          if(used+ww>w-2*pad&&keys.at(-1).length){keys.push([]);used=0;}
          keys.at(-1).push({...item,offset:used});used+=ww;
        }
        let img=null;try{if(svg)img=await rasterSvg(svg,w-2*pad,sharedHeight);}catch(error){}
        const fallback=img?[]:wrap(svg?svgLabels(svg):read(chart),w-2*pad,9,false);
        return {w,titles,keys,img,fallback};
      }));
      const titleHeight=Math.max(...cards.map(c=>c.titles.length))*14;
      const keyHeight=Math.max(...cards.map(c=>c.keys.length))*keyLine;
      const chartHeight=Math.max(sharedHeight,...cards.map(c=>c.fallback.length*13));
      const h=2*pad+titleHeight+keyHeight+chartHeight+3;
      const sectionTitle=base===0?title:'';
      if(h>bottom-top-35){
        if(sectionTitle)heading(sectionTitle,2);
        for(const card of cards){heading(card.titles.join(' '),3);if(card.img){ensure(card.img.height+8);pdf.image(card.img.data,card.img.pixelWidth,card.img.pixelHeight,x+(usable-card.img.width)/2,y,card.img.width,card.img.height);y+=card.img.height+8;}else paragraph(card.fallback.join(' '),{size:9,colour:muted});}
        continue;
      }
      ensure(h+(sectionTitle?44:0)+5);
      if(sectionTitle)heading(sectionTitle,2);
      let left=x;
      for(const c of cards){
        pdf.rectangle(left,y,c.w,h,'#ffffff',edge,0.65);
        let at=y+pad;
        for(const line of c.titles){drawText(line,left+pad,at,titleSize,true,teal);at+=14;}
        at=y+pad+titleHeight;
        for(const entries of c.keys){
          for(const key of entries){pdf.rectangle(left+pad+key.offset,at+2,7,7,key.colour,edge,0.5);drawText(key.label,left+pad+key.offset+10,at,keySize,false,muted);}
          at+=keyLine;
        }
        at=y+pad+titleHeight+keyHeight;
        if(c.img)pdf.image(c.img.data,c.img.pixelWidth,c.img.pixelHeight,left+(c.w-c.img.width)/2,at,c.img.width,c.img.height);
        else for(const line of c.fallback){drawText(line,left+pad,at,9,false,muted);at+=13;}
        left+=c.w+gap;
      }
      y+=h+gap;
    }
  }
  // The app shows the two Estimated Needs tables next to one another.
  // The aligned rows, totals and weekly comparisons preserve that relationship.
  function renderNeedsGrid(node){
    const sections=[...node.children].filter(n=>n.tagName==='SECTION');
    if(sections.length!==2||sections.some(n=>!n.querySelector('.support-goal-risk')))return false;
    const gap=10,w=(usable-gap)/2,pad=3.5,size=9,step=11;
    const palettes=[{head:'#3b587a',light:'#dce5ed',line:'#bdcbd4'},{head:'#28747b',light:'#d7e6e5',line:'#a9c4c4'}];
    const groups=sections.map((section,i)=>{
      const table=section.querySelector('.support-goal-risk'),compare=section.querySelector('.sheet-weekly-comparison');
      const left=x+(w+gap)*i,palette=palettes[i];
      function prepare(rows,weights){
        const widths=weights.map(v=>w*v);
        return rows.map(row=>{
          let col=0,offset=left;
          return rowCells(row).map(cell=>{
            const span=cell.colSpan||1,cellWidth=widths.slice(col,col+span).reduce((a,b)=>a+b,0);
            const bold=cell.tagName==='TH'||row.parentElement?.tagName==='TFOOT'||row.parentElement?.tagName==='THEAD';
            const value={left:offset,w:cellWidth,bold,lines:wrap(read(cell),Math.max(8,cellWidth-2*pad),size,bold)};
            col+=span;offset+=cellWidth;return value;
          });
        });
      }
      const rows=[...table.rows],split=kind=>rows.filter(r=>r.parentElement?.tagName===kind);
      const weights=[.25,.375,.375],comparison=compare?[...compare.rows]:[];
      const count=Math.max(1,...comparison.map(r=>rowCells(r).reduce((n,c)=>n+(c.colSpan||1),0)));
      return {left,palette,title:read(section.querySelector('h3')),heads:prepare(split('THEAD'),weights),body:prepare(rows.filter(r=>!['THEAD','TFOOT'].includes(r.parentElement?.tagName)),weights),foot:prepare(split('TFOOT'),weights),comparisonHeads:prepare(comparison.filter(r=>r.parentElement?.tagName==='THEAD'),Array(count).fill(1/count)),comparisonBody:prepare(comparison.filter(r=>r.parentElement?.tagName!=='THEAD'),Array(count).fill(1/count))};
    });
    const titleLines=groups.map(g=>wrap(g.title,w-2*pad,11,true)),titleHeight=Math.max(...titleLines.map(lines=>lines.length))*14+2*pad;
    for(let i=0;i<groups.length;i++){const g=groups[i];pdf.rectangle(g.left,y,w,titleHeight,g.palette.head);titleLines[i].forEach((line,j)=>drawText(line,g.left+pad,y+pad+j*14,11,true,'#ffffff',g.palette.head));}
    y+=titleHeight;
    function paintRows(key,header=false,comparison=false){
      const count=Math.max(...groups.map(g=>g[key].length));
      for(let index=0;index<count;index++){
        const rows=groups.map(g=>g[key][index]||[]),height=Math.max(1,...rows.flat().map(c=>c.lines.length))*step+2*pad;
        for(let i=0;i<groups.length;i++){
          const g=groups[i],cells=rows[i];
          for(const [j,cell] of cells.entries()){
            const usage=comparison&&j===cells.length-1,fill=usage?'#1b6b82':header?g.palette.light:'#ffffff',colour=usage?'#ffffff':header?teal:ink;
            pdf.rectangle(cell.left,y,cell.w,height,fill,g.palette.line,.45);
            cell.lines.forEach((line,k)=>drawText(line,cell.left+pad,y+pad+k*step,size,cell.bold,colour,fill));
          }
          if(!cells.length&&key==='body')pdf.rectangle(g.left,y,w,height,'#ffffff',g.palette.line,.45);
        }
        y+=height;
      }
    }
    paintRows('heads',true);paintRows('body');paintRows('foot',true);
    y+=5;paintRows('comparisonHeads',true,true);paintRows('comparisonBody',false,true);y+=6;
    return true;
  }
  function formChoiceParts(node){
    const label=node.querySelector('div');if(!label)return {label:read(node),detail:''};
    const detail=label.querySelector('small');
    const main=[...label.childNodes].filter(n=>n!==detail).map(n=>clean(n.textContent||'')).join(' ').trim();
    return {label:main,detail:detail?read(detail):''};
  }
  function renderChoices(nodes){
    const gap=15,options=appendix?2:1,colWidth=(usable-(options-1)*gap)/options,size=9.5,detailSize=8.7,step=12.5,detailStep=11.5;
    for(let i=0;i<nodes.length;i+=options){
      const row=nodes.slice(i,i+options).map(n=>{const parts=formChoiceParts(n),hasDetail=!!parts.detail;return {lines:wrap(parts.label,colWidth-15,size,hasDetail),detail:hasDetail?wrap(parts.detail,colWidth-15,detailSize,false):[],radio:!!n.querySelector('.report-form-radio'),hasDetail};});
      const h=Math.max(...row.map(c=>c.lines.length*step+c.detail.length*detailStep))+5;
      if(h>bottom-top){for(const c of row)paragraph(c.lines.concat(c.detail).join('\n'),{size,left:x+13});continue;}
      ensure(h);row.forEach((c,j)=>{const left=x+j*(colWidth+gap);if(c.radio)pdf.circle(left+4,y+5,3.4,null,muted);else pdf.rectangle(left,y+1,8,8,null,muted);c.lines.forEach((l,k)=>drawText(l,left+13,y+k*step,size,c.hasDetail));c.detail.forEach((l,k)=>drawText(l,left+13,y+c.lines.length*step+k*detailStep,detailSize,false,muted));});y+=h;
    }
  }
  // Wrap reviewed categories as individual coloured runs, keeping the actual
  // evidence colour associated with every label, not just with the paragraph dots.
  function evidenceHeaderLines(labels,prefix,max,size){
    const runs=[];
    if(prefix)runs.push({text:prefix,colour:'#000000',bold:false});
    labels.forEach(label=>runs.push({text:label.text,colour:'#000000',dot:validColour(label.colour),bold:true}));
    const lines=[[]];let used=0;
    for(const run of runs){
      for(const [i,text] of wrap(run.text,max-(run.dot?8:0),size,run.bold).entries()){
        const dot=i===0?run.dot:null,w=length(text,size,run.bold)+(dot?8:0),gap=used?6:0;
        if(used+gap+w>max&&lines.at(-1).length){lines.push([]);used=0;}
        const offset=used+(used?6:0);
        lines.at(-1).push({...run,text,offset,dot});used=offset+w;
      }
    }
    return lines;
  }
  async function renderNote(node){
    const title=read(node.querySelector(':scope > h3'))||'Support note',metadata=[...node.querySelectorAll(':scope > p')],body=node.querySelector(':scope > .note-text'),paras=body?[...body.querySelectorAll('.report-note-paragraph')]:[];
    const primary=metadata[0]?read(metadata[0]):'',titleSize=13,metaSize=9.4,bodySize=11,bodyStep=15.3,pad=7,headerWidth=usable-2*pad;
    const inlinePrimary=!!primary&&length(title,titleSize,true)+length(primary,metaSize,false)+16<=headerWidth;
    const remaining=metadata.slice(inlinePrimary?1:0),submitted=remaining[0]?read(remaining[0]):'',day=remaining[1]?read(remaining[1]):'';
    const inlineDetails=inlinePrimary&&submitted.startsWith('Submitted:')&&day&&!remaining[1].matches('.report-reviewed-evidence')&&length(submitted,metaSize,false)+length(day,metaSize,false)+16<=headerWidth;
    const nameLines=inlinePrimary?[]:wrap(title,headerWidth,titleSize,true);
    const categorySize=8.1,categoryStep=11;
    const extraMeta=remaining.slice(inlineDetails?2:0).filter(item=>!item.matches('.report-reviewed-evidence')).map(item=>({size:metaSize,step:12.7,lines:wrap(read(item),headerWidth,metaSize,false).map(text=>[{text,colour:muted,bold:false,offset:0}])}));
    const reviewed=metadata.find(item=>item.matches('.report-reviewed-evidence'));
    const reviewedLabels=reviewed?[...reviewed.querySelectorAll('.report-reviewed-label')].map(label=>({text:read(label),colour:validColour(label.style.getPropertyValue('--key-colour').trim())})):[];
    // Historical notes have detected paragraph evidence, not worker-selected
    // evidence. Use those existing matches without misattributing them.
    const detected=new Set(paras.flatMap(p=>String(p.getAttribute('title')||'').split(',').map(label=>label.trim()).filter(Boolean)));
    const categories=reviewed?reviewedLabels:legend.filter(item=>detected.has(item.text));
    const prefix='Worker highlighted:';
    const categoryLines=categories.length?evidenceHeaderLines(categories,prefix,headerWidth,categorySize):wrap(prefix+(reviewed?' None selected':' None identified'),headerWidth,categorySize,false).map(text=>[{text,colour:'#000000',bold:false,offset:0}]);
    extraMeta.push({size:categorySize,step:categoryStep,lines:categoryLines});
    const headerHeight=pad*2+(inlinePrimary?18:nameLines.length*17)+(inlineDetails?13:0)+extraMeta.reduce((sum,row)=>sum+row.lines.length*row.step+2,0);
    const linesFor=p=>wrap(read(p),usable-(p.querySelector('.report-evidence-dots')?15:0),bodySize,false).length;
    const paragraphHeight=p=>linesFor(p)*bodyStep+3;
    const gaps=body?[...body.children].filter(child=>child.matches('.report-note-gap')).length:0;
    const bodyHeight=paras.reduce((n,p)=>n+paragraphHeight(p),0)+gaps*12;
    const fullHeight=headerHeight+bodyHeight+17,pageHeight=bottom-top;
    // Place a heading with the beginning of its note, not necessarily two
    // entire paragraphs. The body then wraps naturally onto the next page.
    const firstLines=paras[0]?linesFor(paras[0]):0;
    const firstReserve=(firstLines<=3?firstLines:2)*bodyStep+3+(firstLines===1&&paras.length>1?12+Math.min(linesFor(paras[1]),3)*bodyStep+3:0);
    ensure(fullHeight<=bottom-y?fullHeight:Math.min(pageHeight,headerHeight+firstReserve+17));
    const bg='#eef4f6';pdf.rectangle(x,y,usable,headerHeight,bg);pdf.rectangle(x,y,2,headerHeight,teal);let at=y+pad;
    if(inlinePrimary){drawText(title,x+pad,at,titleSize,true,teal,bg);drawText(primary,right-pad-length(primary,metaSize,false),at+2,metaSize,false,ink,bg);at+=18;}
    else for(const l of nameLines){drawText(l,x+pad,at,titleSize,true,teal,bg);at+=17;}
    if(inlineDetails){drawText(submitted,x+pad,at,metaSize,false,muted,bg);drawText(day,right-pad-length(day,metaSize,false),at,metaSize,false,muted,bg);at+=13;}
    for(const row of extraMeta){for(const line of row.lines){for(const run of line){const left=x+pad+run.offset;if(run.dot)pdf.circle(left+2.2,at+row.size*.52,2,run.dot);drawText(run.text,left+(run.dot?8:0),at,row.size,run.bold,run.colour,bg);}at+=row.step;}at+=2;}
    y+=headerHeight+9;for(const child of node.children)if(child!==body&&!child.matches('h3,p'))await render(child);if(body)await render(body);y+=8;
  }
  function formBlockHeight(node){
    if(node.nodeType!==1)return 0;
    const tag=node.tagName.toLowerCase();
    if(/^h[1-4]$/.test(tag)){const level=Number(tag[1]),size=level===1?24:level===2?16:level===3?12:10.5;return wrap(read(node),usable,size,true).length*size*1.28+(level<=2?16:7);}
    if(node.matches('.report-form-blank'))return (node.matches('.report-form-blank-large')?35:17)+6;
    if(node.matches('.report-form-choices,.report-form-choice')){
      const choices=node.matches('.report-form-choice')?[node]:[...node.querySelectorAll(':scope > .report-form-choice')];
      const colWidth=(usable-15)/2-15;let total=0;
      for(let i=0;i<choices.length;i+=2){total+=Math.max(...choices.slice(i,i+2).map(choice=>{const p=formChoiceParts(choice);return wrap(p.label,colWidth,9.5,!!p.detail).length*12.5+(p.detail?wrap(p.detail,colWidth,8.7,false).length*11.5:0); }))+5;}
      return total;
    }
    if(tag==='table')return node.rows.length*30+11;
    if(tag==='p'){const size=node.matches('.meta,.muted')?9:10.3;return wrap(read(node),usable,size,false).length*size*1.42+6;}
    return [...node.children].reduce((sum,child)=>sum+formBlockHeight(child),0);
  }
  async function render(node){
    if(node.nodeType===3){if(clean(node.nodeValue).trim())paragraph(clean(node.nodeValue).trim());return;}
    if(node.nodeType!==1||node.matches('style,script,.report-actions,.report-evidence-key,.report-evidence-dots,button'))return;
    const tag=node.tagName.toLowerCase();
    if(/^h[1-4]$/.test(tag)){heading(read(node),Number(tag[1]));return;}
    if(reviewPack&&node.matches('.pp-worker-chart')){
      // Vector bars and searchable labels. Do not depend on browser SVG
      // rasterisation to preserve the numerical evidence in the exported PDF.
      let chart;try{chart=JSON.parse(node.getAttribute('data-worker-chart')||'null');}catch(_){}
      const safe=chart&&Array.isArray(chart.labels)&&Array.isArray(chart.series)&&Array.isArray(chart.rows)&&Array.isArray(chart.colours)&&chart.labels.length===chart.rows.length&&chart.labels.length<=24&&chart.series.length>0&&chart.series.length<=4&&Number.isFinite(chart.max)&&chart.max>0&&chart.labels.every(v=>typeof v==='string'&&v.length<120)&&chart.series.every(v=>typeof v==='string'&&v.length<80)&&chart.rows.every(row=>Array.isArray(row)&&row.length===chart.series.length&&row.every(v=>v===null||Number.isFinite(v)&&v>=0));
      if(safe){
        const {labels,series,rows,max,colours}=chart,mixed=series.length>1;
        const format=v=>v===null?'Not recorded':Number(v.toFixed(2)).toLocaleString('en-AU');
        const sum=row=>row.reduce((n,v)=>n+(v??0),0);
        const note=read(node.querySelector('.pp-funding-note')),title=read(node.querySelector('h2'));
        const rowHeight=27,legendHeight=mixed?20:0;
        ensure(Math.min(bottom-top,labels.length*rowHeight+legendHeight+70));
        heading(title,2);
        if(mixed){let left=x;for(let i=0;i<series.length;i++){pdf.rectangle(left,y+1,9,9,validColour(colours[i]));drawText(series[i],left+13,y,9.5,false,muted);left+=length(series[i],9.5,false)+27;}y+=legendHeight;}
        for(let i=0;i<labels.length;i++){
          ensure(rowHeight);const row=rows[i],total=sum(row),rowMax=chart.normaliseRows===true?Math.max(1,total):max;
          const counts=mixed?row.map((v,j)=>series[j]+': '+format(v)).join('  |  '):row.every(v=>v===null)?'Not recorded':format(total)+(series[0]==='Hours'?' h':total===1?' note':' notes');
          drawText(labels[i],x,y,10.5,true,ink);drawText(counts,right-length(counts,9.5,false),y,9.5,false,muted);
          pdf.rectangle(x,y+15,usable,8,'#e4edef');let left=x;
          row.forEach((v,j)=>{const bar=Math.max(0,Math.min(right-left,(v??0)/rowMax*usable));if(bar>0){pdf.rectangle(left,y+15,bar,8,validColour(colours[j]));left+=bar;}});
          y+=rowHeight;
        }
        if(note)paragraph(note,{size:9.5,colour:muted,gapBefore:5,after:8});return;
      }
      for(const child of node.children)await render(child);return;
    }
    if(reviewPack&&node.matches('.review-context-appendix')){
      appendix=false;reviewShifts=false;reviewContext=true;x=margin;usable=right-x;nextPage();
      for(const child of node.children)await render(child);return;
    }
    if(reviewPack&&node.matches('.review-source-appendix,.review-shift-appendix')){
      reviewShifts=node.matches('.review-shift-appendix');if(y>top+1)nextPage();
      for(const child of node.children)await render(child);return;
    }
    if(reviewPack&&tag==='dt'){heading(read(node),4);return;}
    if(reviewPack&&tag==='dd'){
      if(node.children.length){for(const child of node.childNodes)await render(child);}
      else paragraph(read(node),{size:10.3,after:6});return;
    }
    if(reviewPack&&tag==='dl'){for(const child of node.children)await render(child);return;}
    if(reviewPack&&tag==='li'){
      if([...node.children].some(child=>child.tagName==='P')){
        for(const child of node.children)paragraph(read(child),{left:x+6,size:10,after:3,bold:child.tagName==='SPAN'});return;
      }
      paragraph(read(node),{left:x+6,size:10,after:4});return;
    }
    if(node.matches('.report-form-appendix')){appendix=true;x=margin;usable=right-x;nextPage();for(const child of node.children)await render(child);return;}
    if(node.matches('.report-form-step')){const h=formBlockHeight(node);ensure(h<=bottom-top?h:55);for(const child of node.children)await render(child);return;}
    if(node.matches('.report-form-field')){const h=formBlockHeight(node);ensure(h<=bottom-top?h:50);for(const child of node.children)await render(child);return;}
    if(node.matches('.report-form-blank')){blank(node.matches('.report-form-blank-large'));return;}
    if(node.matches('.report-form-choices')){renderChoices([...node.querySelectorAll(':scope > .report-form-choice')]);return;}
    if(node.matches('.report-form-choice')){renderChoices([node]);return;}
    if(node.matches('.note')){await renderNote(node);return;}
    if(node.matches('.note-text')){for(const child of node.childNodes)await render(child);return;}
    if(node.matches('.report-note-gap')){if(y>top+1)y+=12;return;}
    if(node.matches('.report-note-paragraph')){const dots=[...node.querySelectorAll('.report-evidence-dot')].map(n=>n.style.getPropertyValue('--dot-colour').trim());paragraph(read(node),{size:11,step:15.3,max:usable-(dots.length?15:0),dots,after:3,colour:'#243944'});return;}
    if(overviewMode&&node.matches('.sheet-needs-grid')&&renderNeedsGrid(node))return;
    if(node.matches('.funding-history-graphs')){await renderFundingGraphs(node);return;}
    if(tag==='svg'){await renderSvg(node);return;}
    if(tag==='section'){const children=[...node.children].filter(n=>!n.matches('style'));if(children.length>=2&&children[0].tagName==='H2'&&children[1].matches('.funding-history-graphs')){await renderFundingGraphs(children[1],read(children[0]));for(const child of children.slice(2))await render(child);return;}if(children.length>=2&&/^H[23]$/.test(children[0].tagName)){const wrapper=children[1],table=wrapper.tagName==='TABLE'?wrapper:wrapper.matches('.table-wrap')&&wrapper.children.length===1&&wrapper.children[0].tagName==='TABLE'?wrapper.children[0]:null;if(table&&!table.matches('.report-notes-table')){renderTable(table,read(children[0]),Number(children[0].tagName[1]));for(const child of children.slice(2))await render(child);return;}}}
    if(tag==='table'){if(node.matches('.report-notes-table')){for(const article of node.querySelectorAll('article.note'))await render(article);if(!node.querySelector('article.note'))paragraph(read(node));}else renderTable(node);return;}
    if(overviewMode&&tag==='p'){paragraph(read(node),{size:9,step:11.5,after:3});return;}
    if(tag==='p'||node.matches('.finance-label,.finance-value,.finance-subheading,.history-series-key')){paragraph(read(node),{size:node.matches('.meta,.muted,.finance-label')?9:node.matches('.finance-value')?18:10.3,bold:node.matches('.finance-value,.finance-subheading'),colour:node.matches('.meta,.muted,.finance-label')?muted:ink,after:node.matches('.meta')?3:6});return;}
    if(node.matches('.finance-progress')){const value=Number.parseFloat(node.querySelector('span')?.style.width||'0');ensure(9);pdf.rectangle(x,y,usable,5,'#dce9eb');pdf.rectangle(x,y,usable*Math.max(0,Math.min(100,value))/100,5,'#176b73');y+=9;return;}
    const structural=[...node.children].some(child=>/^(?:DIV|SECTION|HEADER|ARTICLE|TABLE|H[1-4]|P|SVG|STYLE|ASIDE|DL|DT|DD|UL|OL|LI)$/i.test(child.tagName)||child.matches('.report-note-paragraph,.report-note-gap'));
    if(!structural){const value=read(node);if(value)paragraph(value);return;}
    for(const child of node.childNodes)await render(child);
  }
  nextPage();
  const finance=!notesPage&&doc.body.querySelector('.report-finance');
  if(finance){
    // Draw the report overview as one measured block. Never split a chart or
    // a needs table across pages, and keep the invoice history on later pages.
    const start=pdf.beginGroup(),startY=y;
    overviewMode=true;bottom=1000000;
    const detail=[];
    for(const child of doc.body.children){
      if(child!==finance){await render(child);continue;}
      let invoices=false;
      for(const section of child.children){
        const title=read(section.querySelector('h2'));
        if(/^Invoice History(?:\s|$)/i.test(title))invoices=true;
        if(invoices)detail.push(section);else await render(section);
      }
    }
    const scale=Math.min(1,(pageBottom-startY)/Math.max(1,y-startY));
    pdf.fitGroup(start,scale,margin,startY,usable);
    bottom=pageBottom;overviewMode=false;
    if(detail.length){nextPage();for(const section of detail)await render(section);}
  }else for(const child of doc.body.children)await render(child);
  return pdf.finish();
}
