(()=>{
 const labels={'Mood notes':'','Emotional regulation':'Emotional regulation',Sleep:'Sleep',Achieved:'What I achieved',Risks:'Worries'};
 const css=document.createElement('style');
 css.textContent='.shift-day-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(210px,28%);gap:18px;align-items:start}.shift-day-side{border-inline-start:1px solid #bbcdd2;padding-inline-start:14px;color:#254952;overflow-wrap:anywhere;white-space:normal}.shift-day-side h3,.shift-day-side h4{margin:0 0 5px;color:#195963}.shift-day-side p,.shift-day-side ul{margin:3px 0 10px;white-space:pre-wrap}.shift-day-side ul{padding-left:20px}.shift-day-side i{display:inline-block;width:16px;height:16px;border-radius:50%;vertical-align:middle;margin-right:6px}.shift-day-side .level{display:table;border:1px solid currentColor;border-radius:5px;padding:1px 6px}.shift-day-side .worry-label{font-weight:400}@media(max-width:850px){.shift-day-layout{display:block}.shift-day-side{margin-top:10px;border-inline-start:0;border-top:1px solid #bbcdd2;padding:10px 0 0}}';
 document.head.append(css);
 function el(parent,tag,text){const e=document.createElement(tag);if(text)e.textContent=text;parent.append(e);return e;}
 function draw(side,day){
   side.replaceChildren();el(side,'h3','Georgia recorded');
   if(!day){el(side,'p','No My day details recorded for this shift.');return;}
   if(day.shade||day.rows.length)el(side,'h4','Today');
   if(day.shade){const p=el(side,'p');el(p,'i').style.backgroundColor=day.shade;p.append('Today’s shade of blue');}
   for(const row of day.rows){
     if(!(row.label in labels))continue;
     if(labels[row.label]){const h=el(side,'h4',labels[row.label]);if(row.label==='Risks')h.className='worry-label';}
     const p=el(side,'p',row.value);
     if(['Sleep','Emotional regulation'].includes(row.label)){p.className='level';p.style.backgroundColor=({'Harder':'#e9def1','Poor':'#e9def1','A bit harder':'#fae9ce',Restless:'#fae9ce',Easier:'#daeee7','A bit easier':'#daeee7',Good:'#daeee7',Restorative:'#daeee7'})[row.value]||'#e6eef7';}
   }
   if(day.goals.length||day.detail){el(side,'h4','Goals I recorded');if(day.goals.length){const ul=el(side,'ul');for(const goal of day.goals)el(ul,'li',goal);}if(day.detail)el(side,'p',day.detail);}
 }
 let lastReader;
 function attach(){
   if(typeof view==='undefined'||view!=='notes'||exampleMode)return;
   const body=document.querySelector('.note-layout .reader > .note-body');
   if(!body||lastReader===body)return;
   const items=filteredNotes(),note=items.find(n=>n.row===selected)||items[0];
   if(!note)return;
   const date=calendarCompactNoteDate(note),row=Number(note.row);
   if(!date||!Number.isSafeInteger(row)||row<2)return;
   lastReader=body;
   const wrap=document.createElement('div');wrap.className='shift-day-layout';body.before(wrap);wrap.append(body);
   const side=el(wrap,'aside');side.className='shift-day-side';side.setAttribute('aria-label','Georgia recorded');
   function load(){side.replaceChildren();el(side,'h3','Georgia recorded');el(side,'p','Loading My day details.');
     google.script.run.withSuccessHandler(day=>{if(side.isConnected)draw(side,day);}).withFailureHandler(()=>{if(!side.isConnected)return;side.replaceChildren();el(side,'h3','Georgia recorded');el(side,'p','My day details could not be loaded.');const b=el(side,'button','Try again');b.type='button';b.onclick=load;}).SUPPORT_APP_shiftDay(row,date);
   }
   load();
 }
 document.addEventListener('DOMContentLoaded',()=>{const root=document.querySelector('#content')||document.querySelector('#app-main');if(root){new MutationObserver(attach).observe(root,{childList:true,subtree:true});attach();}});
})();
