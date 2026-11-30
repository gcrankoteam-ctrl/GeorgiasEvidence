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
  return {addPage,rectangle,line,circle,text,image,unsupported,finish};
}
export async function buildRecordPdf(report,notesPage){
  const doc=new DOMParser().parseFromString(report,'text/html');
  const width=notesPage?595.28:841.89,height=notesPage?841.89:595.28,margin=38,sidebar=notesPage?105:0,x=margin+(notesPage?sidebar+12:0),right=width-margin,usable=right-x,bottom=height-margin;
  const pdf=recordPdfWriter(width,height),measureCanvas=document.createElement('canvas'),measure=measureCanvas.getContext('2d');
  const clean=value=>String(value??'').replace(/[\u00ad\u200b\u2060\ufeff]/g,'').replace(/[\u00a0\u202f]/g,' ').replace(/\r\n?/g,'\n');
  const read=node=>clean(node.textContent||'').trim();
  const ink='#203e4b',teal='#174e5b',muted='#526d78',edge='#b8cdd2',light='#e6f1f3';let y=margin,pages=0;
  const jpeg=canvas=>Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.96).split(',')[1]),c=>c.charCodeAt(0));
  function length(value,size,bold){measure.font=(bold?'bold ':'')+size+'px Arial,Helvetica,sans-serif';return measure.measureText(value).width;}
  function wrap(value,max,size,bold){
    const lines=[];for(const paragraph of clean(value).split('\n')){
      let line='';const words=paragraph.split(/\s+/).filter(Boolean);
      for(const word of words){const next=line?line+' '+word:word;if(length(next,size,bold)<=max){line=next;continue;}if(line){lines.push(line);line='';}let chunk='';for(const ch of word){if(chunk&&length(chunk+ch,size,bold)>max){lines.push(chunk);chunk='';}chunk+=ch;}line=chunk;}
      lines.push(line);
    }return lines.length?lines:[''];
  }
  function drawText(value,left,top,size,bold=false,colour=ink,background='#ffffff'){
    if(!value)return;
    if(pdf.unsupported(value)){
      // Preserve non-WinAnsi glyphs visually and keep the original Unicode in the text layer.
      const w=Math.max(1,length(value,size,bold)+2),h=size*1.4,c=document.createElement('canvas');c.width=Math.ceil(w*3);c.height=Math.ceil(h*3);const g=c.getContext('2d');g.scale(3,3);g.fillStyle=background;g.fillRect(0,0,w,h);g.font=(bold?'bold ':'')+size+'px Arial,Helvetica,sans-serif';g.fillStyle=colour;g.textBaseline='alphabetic';g.fillText(value,0,size);pdf.image(jpeg(c),c.width,c.height,left,top,w,h);pdf.text(value,left,top,size,bold,colour,true);
    }else pdf.text(value,left,top,size,bold,colour);
  }
  const legend=[...doc.querySelectorAll('.report-evidence-key .report-key-label')].map(node=>({text:read(node),colour:node.style.getPropertyValue('--key-colour').trim()}));
  function nextPage(){pdf.addPage();pages++;y=margin;pdf.text(String(pages),width-margin-18,height-24,8,false,muted);if(notesPage&&legend.length){let ly=margin;drawText('Supports evidenced',margin,ly,9,true,teal);ly+=16;for(const item of legend){const lines=wrap(item.text,sidebar-9,8.7,false);pdf.line(margin,ly,margin,ly+Math.max(11,lines.length*11),item.colour,2);for(const l of lines){drawText(l,margin+6,ly,8.7,false);ly+=11;}ly+=5;}}}
  function ensure(h){if(y+h>bottom&&y>margin+1)nextPage();}
  function paragraph(value,opt={}){
    const size=opt.size||10,bold=!!opt.bold,left=opt.left??x,max=opt.max??(right-left),step=opt.step||size*1.42,lines=wrap(value,max,size,bold),dots=opt.dots||[];
    if(opt.gapBefore)y+=opt.gapBefore;
    ensure(Math.min(bottom-margin,Math.max(step,Math.min(lines.length,2)*step)));
    const dotStart=y;
    if(dots.length){const dy=5.2;for(let i=0;i<dots.length;i++)pdf.circle(right-3-(dots.length===1?0:(1-i%2)*dy),dotStart+3+Math.floor(i/2)*dy,1.875,dots[i]);}
    for(const l of lines){ensure(step);drawText(l,left,y,size,bold,opt.colour||ink);y+=step;}
    if(dots.length&&y>=dotStart&&y<dotStart+Math.ceil(dots.length/2)*5.2)y=dotStart+Math.ceil(dots.length/2)*5.2;
    y+=opt.after??4;
  }
  function heading(value,level){const size=level===1?22:level===2?15:level===3?12:10.5;ensure(size*2.3);if(level<=2&&y>margin)y+=5;paragraph(value,{size,bold:true,colour:teal,after:level===1?4:6});if(level===2){pdf.line(x,y-2,right,y-2,edge,0.75);y+=4;}}
  function blank(large=false){const h=large?37:19;ensure(h+2);if(large)pdf.rectangle(x,y,usable,h,null,edge);else pdf.line(x,y+h,right,y+h,edge);y+=h+6;}
  function rowCells(row){return [...row.children].filter(n=>n.tagName==='TH'||n.tagName==='TD');}
  function renderTable(table){
    const rows=[...table.rows];if(!rows.length)return;
    const colCount=Math.max(...rows.map(row=>rowCells(row).reduce((n,cell)=>n+(cell.colSpan||1),0)));if(!colCount)return;
    const weights=Array(colCount).fill(1);for(const row of rows.slice(0,Math.min(rows.length,80))){let col=0;for(const cell of rowCells(row)){const span=cell.colSpan||1;const value=read(cell);if(span===1)weights[col]=Math.max(weights[col],Math.min(4.1,Math.sqrt(Math.max(2,value.length))/2.8));col+=span;}}
    const sum=weights.reduce((a,b)=>a+b,0),widths=weights.map(v=>usable*v/sum),size=colCount>=10?7.5:colCount>=7?8.2:9,step=size*1.3,pad=3;
    const heads=rows.filter(r=>r.parentElement?.tagName==='THEAD'),dataRows=rows.filter(r=>r.parentElement?.tagName!=='THEAD');
    function prepare(row){let col=0;return rowCells(row).map(cell=>{const span=cell.colSpan||1,left=x+widths.slice(0,col).reduce((a,b)=>a+b,0),w=widths.slice(col,col+span).reduce((a,b)=>a+b,0);col+=span;const bold=cell.tagName==='TH',mark=!!cell.querySelector('.report-form-mark');return {left,w,bold,mark,lines:wrap(read(cell),Math.max(8,w-2*pad),size,bold)};});}
    function paint(cells,offset,count,head){const h=count*step+pad*2;for(const cell of cells){pdf.rectangle(cell.left,y,cell.w,h,head?light:null,edge,0.35);for(let i=0;i<count;i++){const l=cell.lines[offset+i];if(l)drawText(l,cell.left+pad,y+pad+i*step,size,head||cell.bold,head?teal:ink,head?light:'#ffffff');}if(cell.mark&&offset===0)pdf.circle(cell.left+cell.w/2,y+h/2,3.6,null,muted);}y+=h;}
    const header=()=>{for(const r of heads){const cells=prepare(r),n=Math.max(...cells.map(c=>c.lines.length));paint(cells,0,n,true);}};
    const headerHeight=heads.reduce((n,r)=>n+Math.max(...prepare(r).map(c=>c.lines.length))*step+2*pad,0);
    ensure(headerHeight+step+2*pad);header();
    for(const row of dataRows){const cells=prepare(row),total=Math.max(...cells.map(c=>c.lines.length));let offset=0;
      if(total*step+2*pad<=bottom-margin-headerHeight&&y+total*step+2*pad>bottom){nextPage();header();}
      while(offset<total){let available=Math.floor((bottom-y-2*pad)/step);if(available<1){nextPage();header();available=Math.floor((bottom-y-2*pad)/step);}if(available<1)throw Error('Table header is too tall for a PDF page');const n=Math.min(available,total-offset);paint(cells,offset,n,false);offset+=n;if(offset<total){nextPage();header();}}
    }y+=7;
  }
  async function renderSvg(node){
    const svg=node.cloneNode(true);svg.querySelectorAll('script,foreignObject,image').forEach(el=>el.remove());for(const item of [svg,...svg.querySelectorAll('*')])for(const attr of [...item.attributes])if(/^on/i.test(attr.name)||/^(?:href|xlink:href)$/i.test(attr.name)&&!attr.value.startsWith('#'))item.removeAttribute(attr.name);
    const vb=(svg.getAttribute('viewBox')||'').split(/[ ,]+/).map(Number);const w=vb.length===4&&vb[2]>0?vb[2]:640,h=vb.length===4&&vb[3]>0?vb[3]:240;
    svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));
    const drawWidth=Math.min(usable,Math.max(220,w*0.75)),drawHeight=Math.min(220,drawWidth*h/w),canvas=document.createElement('canvas');canvas.width=Math.ceil(drawWidth*2);canvas.height=Math.ceil(drawHeight*2);
    try{const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));await img.decode();const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height);ensure(drawHeight+6);pdf.image(jpeg(canvas),canvas.width,canvas.height,x,y,drawWidth,drawHeight);y+=drawHeight+6;}
    catch(error){const labels=[...node.querySelectorAll('text,title')].map(read).filter(Boolean);paragraph(labels.length?labels.join(' · '):'Chart image unavailable',{size:9,colour:muted});}
  }
  async function render(node){
    if(node.nodeType===3){if(clean(node.nodeValue).trim())paragraph(clean(node.nodeValue).trim());return;}
    if(node.nodeType!==1||node.matches('style,script,.report-actions,.report-evidence-key,.report-evidence-dots,button'))return;
    const tag=node.tagName.toLowerCase();
    if(/^h[1-4]$/.test(tag)){heading(read(node),Number(tag[1]));return;}
    if(node.matches('.report-form-appendix')){if(y>margin+1)nextPage();for(const child of node.children)await render(child);return;}
    if(node.matches('.report-form-blank')){blank(node.matches('.report-form-blank-large'));return;}
    if(node.matches('.report-form-choice')){const label=node.querySelector('div'),txt=label?[...label.childNodes].map(n=>clean(n.textContent||'')).join(' '):read(node);ensure(14);if(node.querySelector('.report-form-radio'))pdf.circle(x+4,y+5,3.4,null,muted);else pdf.rectangle(x,y+1,8,8,null,muted);paragraph(txt,{size:9,left:x+13,after:3});return;}
    if(node.matches('.note')){ensure(44);pdf.line(x,y,right,y,edge);y+=7;for(const child of node.children)await render(child);y+=7;return;}
    if(node.matches('.note-text')){for(const child of node.childNodes)await render(child);return;}
    if(node.matches('.report-note-gap')){y+=4;return;}
    if(node.matches('.report-note-paragraph')){const dots=[...node.querySelectorAll('.report-evidence-dot')].map(n=>n.style.getPropertyValue('--dot-colour').trim());paragraph(read(node),{size:9.6,step:13.5,max:usable-(dots.length?14:0),dots,after:2});return;}
    if(tag==='svg'){await renderSvg(node);return;}
    if(tag==='table'){if(node.matches('.report-notes-table')){for(const article of node.querySelectorAll('article.note'))await render(article);if(!node.querySelector('article.note'))paragraph(read(node));}else renderTable(node);return;}
    if(tag==='p'||node.matches('.finance-label,.finance-value,.finance-subheading,.history-series-key')){paragraph(read(node),{size:node.matches('.meta,.muted,.finance-label')?8.7:node.matches('.finance-value')?18:10,bold:node.matches('.finance-value,.finance-subheading'),colour:node.matches('.meta,.muted,.finance-label')?muted:ink,after:node.matches('.meta')?2:5});return;}
    if(node.matches('.finance-progress')){const value=Number.parseFloat(node.querySelector('span')?.style.width||'0');ensure(9);pdf.rectangle(x,y,usable,5,'#dce9eb');pdf.rectangle(x,y,usable*Math.max(0,Math.min(100,value))/100,5,'#176b73');y+=9;return;}
    const structural=[...node.children].some(child=>/^(?:DIV|SECTION|HEADER|ARTICLE|TABLE|H[1-4]|P|SVG|STYLE|ASIDE)$/i.test(child.tagName)||child.matches('.report-note-paragraph,.report-note-gap'));
    if(!structural){const value=read(node);if(value)paragraph(value);return;}
    for(const child of node.childNodes)await render(child);
  }
  nextPage();for(const child of doc.body.children)await render(child);return pdf.finish();
}
