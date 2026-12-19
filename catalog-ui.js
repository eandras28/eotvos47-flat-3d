const $=id=>document.getElementById(id);
const rooms={general:'Whole flat',living:'Living & dining',master:'Main bedroom',kitchen:'Kitchen',bathroom:'Bathroom',work:'Study',hall:'Hallway'};
const storeKey='eotvos47_rebuild_catalog_v1';
const money=new Intl.NumberFormat('en-HU',{style:'currency',currency:'HUF',maximumFractionDigits:0});
function element(type,text){
  const node=document.createElement(type);
  if(text!==undefined)node.textContent=text;
  return node;
}
function url(value){
  try{const parsed=new URL(value);return ['http:','https:'].includes(parsed.protocol)?parsed.href:''}catch{return ''}
}

export function wireCatalog(original,inspect,contextualize=item=>item){
  let stored={edits:{},extras:[]};
  try{const values=JSON.parse(localStorage.getItem(storeKey));if(values)stored=values}catch{}
  const rows=()=>[...original.map(entry=>({...contextualize(entry),...stored.edits[entry.id]})),...stored.extras];
  const save=()=>localStorage.setItem(storeKey,JSON.stringify(stored));
  let selected='';
  for(const [id,name] of Object.entries(rooms)){
    $('filter').add(new Option(name,id));
    $('expense').elements.room.add(new Option(name,id));
  }
  $('filter').insertBefore(new Option('All rooms','all'),$('filter').firstChild);
  $('filter').value='all';

  function update(id,fields){
    const extra=stored.extras.find(row=>row.id===id);
    if(extra)Object.assign(extra,fields);
    else stored.edits[id]={...stored.edits[id],...fields};
    save();
  }
  function input(type,value,label){
    const field=element('input');field.type=type;field.value=value??'';
    field.setAttribute('aria-label',label);
    if(type==='number')field.min=0;
    return field;
  }
  const value=field=>field.value===''?null:Number(field.value);
  const filtered=()=>rows().filter(item=>$('filter').value==='all'||item.roomGroup===$('filter').value);
  function totals(){
    const entries=filtered();
    $('count').textContent=`${entries.length} ${entries.length===1?'item':'items'}`;
    $('total').textContent=money.format(entries.reduce((sum,e)=>sum+(Number(e.priceHuf)||0),0));
  }
  function table(){
    const body=$('rows');
    body.replaceChildren();
    for(const entry of filtered()){
      const tr=element('tr');
      const name=element('button',entry.name);name.type='button';name.onclick=()=>open(entry.id);
      const price=input('number',entry.priceHuf,`Price for ${entry.name}`);
      const product=input('url',entry.url,`Product URL for ${entry.name}`);
      price.onchange=()=>{if(price.reportValidity()){update(entry.id,{priceHuf:value(price)});totals()}};
      product.onchange=()=>{if(product.reportValidity()&&(!product.value||url(product.value)))update(entry.id,{url:url(product.value)})};
      for(const field of [name,entry.room,entry.dimensions||'—',price,product]){
        const td=element('td');
        if(typeof field==='string')td.textContent=field;else td.append(field);
        tr.append(td);
      }
      body.append(tr);
    }
    totals();
  }
  function open(id,render=true){
    const entry=rows().find(item=>item.id===id);
    if(!entry)return;
    selected=id;
    $('item-room').textContent=entry.room;
    $('item-name').textContent=entry.name;
    $('specs').replaceChildren();
    for(const [label,text] of [['Category',entry.category],['Dimensions',entry.dimensions],['Finish',entry.material]]){
      if(!text)continue;
      const row=element('div');
      row.append(element('dt',label),element('dd',text));$('specs').append(row);
    }
    $('notes').textContent=entry.notes||'';
    const product=url(entry.url);
    $('product').hidden=!product;
    $('product').href=product||'#';
    const photo=url(entry.imageUrl)||(/^assets\/[\w.-]+$/.test(entry.localImage)?entry.localImage:'');
    $('product-photo').hidden=!photo;
    if(photo)$('product-photo').src=photo;else $('product-photo').removeAttribute('src');
    $('product-photo').onerror=()=>{$('product-photo').hidden=true};
    const edit=$('edit-item').elements;
    edit.price.value=entry.priceHuf??'';
    edit.url.value=entry.url||'';
    edit.image.value=entry.imageUrl||'';
    $('candidates').replaceChildren();
    for(const candidate of entry.candidates||[]){
      const row=element('div');row.className='candidate';
      const link=element('a',candidate.title);
      link.href=url(candidate.url)||'#';link.target='_blank';link.rel='noopener noreferrer';
      const note=element('small',[candidate.priceHuf!=null?money.format(candidate.priceHuf):'',candidate.note].filter(Boolean).join(' · '));
      const use=element('button','Use listing');
      use.onclick=()=>{
        update(id,{url:url(candidate.url),priceHuf:candidate.priceHuf??entry.priceHuf});
        table();open(id,false);
      };
      row.append(link,note,use);$('candidates').append(row);
    }
    if(!$('item').open)$('item').showModal();
    if(render)inspect(entry);
  }
  $('open-budget').onclick=()=>{table();$('budget').showModal()};
  $('filter').onchange=table;
  $('edit-item').onsubmit=event=>{
    event.preventDefault();const {price,url:product,image}=event.target.elements;
    update(selected,{priceHuf:value(price),url:url(product.value),imageUrl:url(image.value)});
    table();open(selected,false);
  };
  $('add-candidate').onsubmit=event=>{
    event.preventDefault();const {title,price,url:product}=event.target.elements;
    const entry=rows().find(item=>item.id===selected);
    if(!url(product.value))return;
    update(selected,{candidates:[...(entry.candidates||[]),{title:title.value.trim(),priceHuf:value(price),url:url(product.value)}]});
    event.target.reset();open(selected,false);
  };
  $('expense').onsubmit=event=>{
    event.preventDefault();const {name,room,price,url:product}=event.target.elements;
    if(!name.value.trim())return;
    stored.extras.push({id:crypto.randomUUID(),name:name.value.trim(),room:rooms[room.value],roomGroup:room.value,priceHuf:value(price),url:url(product.value)});
    save();event.target.reset();$('filter').value='all';table();
  };
  $('export').onclick=()=>{
    const escape=value=>{
      const s=String(value??'');
      return '"'+(/^[=+\-@\t\r]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
    };
    const data=[['Item','Room','Dimensions','Price (HUF)','Product URL'],
      ...filtered().map(e=>[e.name,e.room,e.dimensions,e.priceHuf,e.url])];
    const csv=new Blob(['\uFEFF'+data.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const href=URL.createObjectURL(csv);
    const link=element('a');link.href=href;link.download='eotvos47-planned-budget.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  };
  return {open};
}
