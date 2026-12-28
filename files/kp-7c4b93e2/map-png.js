// Full source cells only. Encode strips so a whole-site image needs no giant canvas.
(()=>{
 const studio=typeof paintPlots==='function'
 const dialog=document.createElement('dialog')
 dialog.id='pngDialog'
 dialog.setAttribute('aria-labelledby','pngTitle')
 dialog.innerHTML=`<style>
 #pngDialog{width:min(440px,94vw);color:#183c35;border:0;border-radius:12px;padding:22px;font:15px/1.45 system-ui}
 #pngDialog::backdrop{background:#08291fb0}
 #pngDialog h2{font:25px Georgia;margin:0}
 #pngDialog p,#pngDialog label,#pngDialog progress{margin:12px 0;display:block}
 #pngDialog select,#pngDialog progress{width:100%}
 #pngDialog input{vertical-align:middle}
 #pngDialog a{color:#175a45;text-decoration:underline}
 #pngDialog .pngActions{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}
 #pngDialog [hidden]{display:none!important}
 </style>
 <h2 id="pngTitle">Download map</h2>
 <p>Full-resolution PNG of the current view. At native size, each pixel represents one source cell. Gaps in imagery are transparent.</p>
 <select id="pngYear" aria-label="Map to download"></select>
 <label hidden><input type="checkbox" id="pngEnlarge"> Enlarge for display without adding detail</label>
 <p id="pngInfo"></p>
 <label><input type="checkbox" id="pngMarks" checked> Include visible boundaries${studio?' and tracings':''}</label>
 <p>Images stay on your device. We count PNG download requests without sending your image, location or observer code.</p>
 <progress id="pngBar" hidden></progress>
 <p role="status" id="pngStatus"></p>
 <p id="pngLinks" hidden><a id="pngAgain">Download PNG again</a> · <a id="pngWorld">World file (.pgw)</a><br><small>For GIS, keep both files together and assign NAD83 / UTM zone 14N (EPSG:26914).</small></p>
 <div class="pngActions"><button id="pngClose">Close</button><button id="pngStart" class="primary">Download PNG</button></div>`
 document.body.append(dialog)
 const enlarge=$('pngEnlarge'),select=$('pngYear'),marks=$('pngMarks'),start=$('pngStart'),bar=$('pngBar'),status=$('pngStatus'),links=$('pngLinks')
 let job,urls=[]
 function view(){
  const i=Number(select.value),{sel,c}=panes[i],year=sel.value
  const [nx,ny,res,west,north,levels]=layers[year]
  const w=c.clientWidth,h=c.clientHeight
  const x=(X-west)/res,y=(north-Y)/res,dx=w*m/(2*res),dy=h*m/(2*res)
  const left=Math.max(0,Math.floor(x-dx)),right=Math.min(nx,Math.ceil(x+dx))
  const top=Math.max(0,Math.floor(y-dy)),bottom=Math.min(ny,Math.ceil(y+dy))
  const tiles=levels[0].map(key=>{
   const [a,b]=key.split('_').map(Number)
   return {x:512*a,y:512*b,key}
  }).filter(t=>t.x<right&&t.x+512>left&&t.y<bottom&&t.y+512>top)
  const factor=Math.ceil(res/m)
  const allow=factor>1&&(right-left)*(bottom-top)*factor**2<15000000&&Math.max(right-left,bottom-top)*factor<15000
  return {allow,scale:allow&&enlarge.checked?factor:1,year,c,w,h,i,left,right,top,bottom,width:right-left,height:bottom-top,res,west,north,tiles,
   ratio:m/res,offsetX:x-dx-left,offsetY:y-dy-top,clipped:x-dx<0||y-dy<0||x+dx>nx||y+dy>ny}
 }
 function info(){
  const v=view()
  enlarge.parentElement.hidden=!v.allow;links.hidden=true;status.textContent='';start.disabled=!v.tiles.length
  $('pngInfo').textContent=v.tiles.length?
   (v.width*v.scale).toLocaleString()+' × '+(v.height*v.scale).toLocaleString()+' px · '+(v.scale>1?v.scale+'× display enlargement · ':'')+Number(v.res.toFixed(4))+' m/source pixel'+(v.year==2023?' · Web reference':'')+
   (v.clipped?' · Cropped to image extent.':'')+(v.width*v.height>25000000?' Large image. Allow time for the download or zoom in for a smaller file.':'')
   :'No imagery here. Pan or zoom back into Konza.'
 }
 $('downloadMap').onclick=()=>{
  select.replaceChildren()
  panes.forEach(({c,sel},i)=>{
   if(c.clientWidth&&c.clientHeight)select.add(new Option(sel.value+' · '+(studio?['Working map','Reference'][i]:['First map','Second map'][i]),i))
  })
  marks.checked=studio||$('lines').checked
  marks.parentElement.hidden=!marks.checked
  enlarge.checked=false;dialog.showModal();info()
 }
 select.onchange=marks.onchange=enlarge.onchange=info
 const cancel=()=>{if(job){job.abort();status.textContent='Stopping…'}else dialog.close()}
 $('pngClose').onclick=cancel
 dialog.oncancel=e=>{e.preventDefault();cancel()}
 dialog.onclose=()=>{const stale=urls;urls=[];setTimeout(()=>stale.forEach(u=>URL.revokeObjectURL(u)),60000)}
 window.addEventListener('resize',()=>{if(dialog.open){if(job)job.abort();else info()}})
 const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
  return value
 })
 function chunk(name,data){
  const b=new Uint8Array(data.length+12),dv=new DataView(b.buffer)
  dv.setUint32(0,data.length);b.set(new TextEncoder().encode(name),4);b.set(data,8)
  let crc=-1
  for(let i=4;i<b.length-4;i++)crc=crcTable[(crc^b[i])&255]^(crc>>>8)
  dv.setUint32(b.length-4,~crc)
  return b
 }
 function annotate(ctx,v){
  if($('lines').checked){
   ctx.beginPath()
   for(const rings of Object.values(areas))for(const ring of rings)ring.forEach(([a,b],i)=>ctx[i?'lineTo':'moveTo']((a-v.west)/v.res-v.left,(v.north-b)/v.res-v.top))
   ctx.lineWidth=3*v.ratio;ctx.strokeStyle='#0007';ctx.stroke()
   ctx.lineWidth=1.45*v.ratio;ctx.strokeStyle='#fff6bf';ctx.stroke()
  }
  if(studio){
   ctx.translate(v.offsetX,v.offsetY)
   paintPlots(ctx,v.c,v.i===0,v.ratio,v.w,v.h)
  }
 }
 async function enlarged(v,signal){
  const canvas=document.createElement('canvas')
  canvas.width=v.width*v.scale;canvas.height=v.height*v.scale
  const ctx=canvas.getContext('2d')
  ctx.scale(v.scale,v.scale);ctx.imageSmoothingEnabled=false
  try{
   for(const tile of v.tiles){
    const [n,pos,len]=tileIndex[v.year+'/0/'+tile.key+'.webp']
    const data=await tilePack(n)
    signal.throwIfAborted()
    const bitmap=await createImageBitmap(data.slice(pos,pos+len,'image/webp'),{colorSpaceConversion:'none'})
    try{ctx.drawImage(bitmap,tile.x-v.left,tile.y-v.top)}finally{bitmap.close()}
   }
   if(marks.checked)annotate(ctx,v)
   const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'))
   signal.throwIfAborted()
   if(!blob)throw Error('Image too large')
   return blob
  }finally{canvas.width=0}
 }
 async function encode(v,signal){
  if(v.scale>1)return enlarged(v,signal)
  const head=new Uint8Array(13),dv=new DataView(head.buffer)
  dv.setUint32(0,v.width);dv.setUint32(4,v.height);head.set([8,6],8)
  const pieces=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',head)]
  const stream=new CompressionStream('deflate'),writer=stream.writable.getWriter()
  const done=stream.readable.pipeTo(new WritableStream({write(data){pieces.push(chunk('IDAT',data))}}))
  done.catch(()=>{})
  const strip=document.createElement('canvas')
  strip.width=v.width;strip.height=Math.min(v.height,512)
  const ctx=strip.getContext('2d',{willReadFrequently:true})
  const batches=new Map(),remaining=new Map()
  for(const t of v.tiles){
   const [n,pos,len]=tileIndex[v.year+'/0/'+t.key+'.webp']
   if(!batches.has(t.y))batches.set(t.y,[])
   batches.get(t.y).push({...t,n,pos,len})
   remaining.set(n,(remaining.get(n)||0)+1)
  }
  const data=new Map()
  try{
   for(let y=v.top;y<v.bottom;){
    signal.throwIfAborted()
    const row=Math.floor(y/512)*512,rows=Math.min(row+512,v.bottom)-y
    ctx.clearRect(0,0,v.width,rows)
    const tiles=batches.get(row)||[]
    for(let k=0;k<tiles.length;k+=4){
     signal.throwIfAborted()
     await Promise.all(tiles.slice(k,k+4).map(async t=>{
      if(!data.has(t.n))data.set(t.n,tilePack(t.n))
      const blob=await data.get(t.n)
      signal.throwIfAborted()
      const img=await createImageBitmap(blob.slice(t.pos,t.pos+t.len,'image/webp'),{colorSpaceConversion:'none'})
      try{ctx.drawImage(img,t.x-v.left,t.y-y)}finally{img.close()}
      remaining.set(t.n,remaining.get(t.n)-1)
      if(!remaining.get(t.n))data.delete(t.n)
     }))
    }
    if(marks.checked){
     ctx.save();ctx.translate(0,v.top-y);annotate(ctx,v);ctx.restore()
    }
    for(let j=0;j<rows;j+=32){
     signal.throwIfAborted()
     const h=Math.min(32,rows-j),pixels=ctx.getImageData(0,j,v.width,h).data,stride=v.width*4
     const filtered=new Uint8Array(h*(stride+1))
     // PNG Sub filter, resetting at the start of each scanline.
     for(let a=0,b=0;a<pixels.length;){
      filtered[b++]=1
      const end=a+stride
      for(let k=0;k<4;k++)filtered[b++]=pixels[a++]
      for(;a<end;a++)filtered[b++]=pixels[a]-pixels[a-4]
     }
     await writer.write(filtered)
    }
    y+=rows;bar.value=y-v.top;status.textContent='Preparing '+v.year+' · '+Math.round(bar.value*100/v.height)+'%'
    await new Promise(r=>setTimeout(r,0))
   }
   await writer.close();await done;signal.throwIfAborted()
   pieces.push(chunk('IEND',new Uint8Array()))
   return new Blob(pieces,{type:'image/png'})
  }catch(e){await writer.abort().catch(()=>{});throw e}
  finally{strip.width=0;data.clear()}
 }
 $('pngAgain').addEventListener('click',()=>{
  // Count the automatic download and explicit retries. Never block delivery.
  fetch('https://konza-pilot-7c4b93e2.thrivingtune2.chatgpt.site/map-downloads',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{})
 })
 start.onclick=async()=>{
  if(job)return
  const v=view()
  if(!v.tiles.length)return info()
  job=new AbortController()
  enlarge.disabled=select.disabled=marks.disabled=start.disabled=true
  links.hidden=true;bar.hidden=false;bar.max=v.height;bar.value=0
  $('pngClose').textContent='Cancel';status.textContent='Loading original imagery…'
  try{
   const png=await encode(v,job.signal)
   const step=v.res/v.scale,world=[step,0,0,-step,v.west+v.left*v.res+step/2,v.north-v.top*v.res-step/2].join('\r\n')+'\r\n'
   const name='Konza-'+v.year+'-'+v.left+'-'+v.top+'-'+v.width+'x'+v.height+(v.scale>1?'-display'+v.scale+'x':'')+(marks.checked?'-marked':'')
   for(const [id,file,suffix] of [['pngAgain',png,'.png'],['pngWorld',new Blob([world],{type:'application/octet-stream'}),'.pgw']]){
    const a=$(id);a.href=URL.createObjectURL(file);urls.push(a.href);a.download=name+suffix
   }
   links.hidden=false;status.textContent='PNG ready. If the download did not start, use the link below.'
   $('pngAgain').click()
  }catch(e){
   status.textContent=job.signal.aborted?'Export canceled.':'Could not prepare the full image. Check your connection, retry or zoom in for a smaller area.'
  }finally{
   job=null;bar.hidden=true;enlarge.disabled=select.disabled=marks.disabled=start.disabled=false;$('pngClose').textContent='Close'
  }
 }
})()
