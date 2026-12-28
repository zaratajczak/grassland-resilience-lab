Object.assign(layers,ref)
const $=id=>document.getElementById(id), cache=new Map(), small=typeof embedded!='undefined', box=small?[709200,709950,4327200,4328050]:[706195,712928,4326825,4334742]
let X=709555,Y=4327650,m=.6,frame,coord,drag
const panes=[1939,2019].map((year,i)=>{
 const s=document.createElement('section');$('maps').append(s)
 s.innerHTML='<canvas tabindex="0" aria-label="Aerial image, arrow keys to pan, plus and minus to zoom"></canvas><div class="top"><select aria-label="'+(i?'Right':'Left')+' year"></select><span></span></div><div class="north">↑ N</div><div class="scale"><span></span><b></b></div><div class="note"></div>'
 const q=k=>s.querySelector(k),c=q('canvas'),sel=q('select')
 for(let y of Object.keys(layers))sel.add(new Option(y,y))
 sel.value=year;sel.onchange=refresh
 c.onwheel=e=>{e.preventDefault();zoom(Math.exp(Math.max(-.6,Math.min(.6,e.deltaY*.003))),e.offsetX-c.clientWidth/2,e.offsetY-c.clientHeight/2)}
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,X,Y,e.pointerId]}
 c.onpointermove=e=>{if(drag&&drag[4]===e.pointerId){X=drag[2]-(e.clientX-drag[0])*m;Y=drag[3]+(e.clientY-drag[1])*m;refresh()}}
 c.onpointerup=e=>{if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<3){X=drag[2]+(e.offsetX-c.clientWidth/2)*m;Y=drag[3]-(e.offsetY-c.clientHeight/2)*m;refresh()}drag=null}
 c.onpointercancel=()=>drag=null
 c.ondblclick=()=>zoom(.5)
 c.onkeydown=e=>{if(e.key=='+'||e.key=='=')zoom(.5);else if(e.key=='-')zoom(2);else if(e.key.startsWith('Arrow')){e.preventDefault();X+=m*60*((e.key=='ArrowRight')-(e.key=='ArrowLeft'));Y+=m*60*((e.key=='ArrowUp')-(e.key=='ArrowDown'));refresh()}}
 return {s,c,sel,q}
})
function zoom(f,x=0,y=0){let n=Math.max(.025,Math.min(50,m*f));X+=x*(m-n);Y-=y*(m-n);m=n;refresh()}
function refresh(){if(!frame)frame=requestAnimationFrame(draw)}
function draw(){
 frame=0
 X=Math.max(box[0],Math.min(box[1],X));Y=Math.max(box[2],Math.min(box[3],Y))
 let x=(X-709500)/1000,y=(Y-4330800)/1000
 coord=C.map(row=>row.reduce((a,b,i)=>a+b*[1,x,y,x*x,y*y,x*y,x**3,y**3,x*x*y,x*y*y][i],0).toFixed(6))
 $('loc').textContent=coord[1]+', '+coord[0]
 $('utm').textContent='UTM 14N   '+X.toFixed(1)+' E  ·  '+Y.toFixed(1)+' N'
 const visible=new Set()
 for(let {c,sel,q} of panes){
 let w=c.clientWidth,h=c.clientHeight,d=devicePixelRatio||1;if(!w)continue
 let W=Math.round(w*d),H=Math.round(h*d);if(c.width!=W||c.height!=H){c.width=W;c.height=H}
 let ctx=c.getContext('2d'),year=sel.value,[nx,ny,r,west,north,keys]=layers[year],mag=r*d/m
 let l=Math.max(0,Math.min(5,Math.floor(Math.log2(1/mag)+1e-8))),p=r*2**l,sz=512*p,unit=d/m
 ctx.clearRect(0,0,W,H);ctx.imageSmoothingEnabled=$('smooth').checked||mag<.99999
 let originX=W/2+(west-X)*unit,originY=H/2+(Y-north)*unit
 let count=0,failed=false,pending=false
 for(let k of keys[l]){
 let [i,j]=k.split('_').map(Number),a=Math.round(originX+i*sz*unit),b=Math.round(originY+j*sz*unit)
 if(a>=W||b>=H||a+sz*unit<0||b+sz*unit<0)continue
 let url=year+'/'+l+'/'+k+'.webp';visible.add(url);count++
 let t=cache.get(url)
 if(!t){t=new Image();cache.set(url,t);loadTile(t,url,refresh)}
 if(t.busy||!t.complete){pending=true;continue}if(!t.naturalWidth){failed=true;continue}
 ctx.drawImage(t,a,b,Math.round(originX+(512*i+t.width)*p*unit)-a,Math.round(originY+(512*j+t.height)*p*unit)-b)
 }
 if($('lines').checked){
 ctx.beginPath()
 for(let ps of Object.values(areas))for(let ring of ps)ring.forEach(([ex,ey],i)=>ctx[i?'lineTo':'moveTo'](W/2+(ex-X)*unit,H/2+(Y-ey)*unit))
 ctx.lineWidth=3*d;ctx.strokeStyle='#0007';ctx.stroke();ctx.lineWidth=1.45*d;ctx.strokeStyle='#fff6bf';ctx.stroke()
 }
 ctx.beginPath();for(let sign of [-1,1]){ctx.moveTo(W/2+sign*4*d,H/2);ctx.lineTo(W/2+sign*12*d,H/2);ctx.moveTo(W/2,H/2+sign*4*d);ctx.lineTo(W/2,H/2+sign*12*d)}
 ctx.strokeStyle='#000b';ctx.lineWidth=3*d;ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=1.4*d;ctx.stroke()
 q('.top span').textContent=(year=='2023'?'Web · ':'')+(+r.toFixed(3))+' m  ·  '+mag.toFixed(2)+'×'
 let bar=[.5,1,2,5,10,20,50,100,200,500,1000,2000,5000].filter(v=>v<=m*Math.min(w*.28,125)).pop()||.5
 q('.scale b').style.width=bar/m+'px';q('.scale span').textContent=bar+' m'
 q('.note').textContent=failed?'Tile unavailable':pending?'Loading…':count?Math.round(w*m)+' m wide':'No imagery here'
 }
 if(cache.size>130)for(let key of cache.keys())if(!visible.has(key))cache.delete(key)
}
function fit([a,b,c,d]){X=(a+b)/2;Y=(c+d)/2;let el=panes[0].c;m=Math.max((b-a)/el.clientWidth,(d-c)/el.clientHeight)*1.16;refresh()}
for(let name of (small?['20B']:Object.keys(areas).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))))$('place').add(new Option(name,name))
$('place').onchange=e=>{let rings=areas[e.target.value];if(rings){let pts=rings.flat(),x=pts.map(p=>p[0]),y=pts.map(p=>p[1]);fit([Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)])}e.target.selectedIndex=0}
$('home').onclick=()=>fit(box);if(small){$('home').textContent='Full crop';$('place').hidden=true;document.querySelector('h1').textContent='Konza Prairie · 20B detail'}
$('start').onclick=()=>{X=709555;Y=4327650;m=.6;refresh()}
$('native').onclick=()=>{m=layers[panes[0].sel.value][2]*devicePixelRatio;refresh()}
$('plus').onclick=()=>zoom(.5);$('minus').onclick=()=>zoom(2)
$('lines').onchange=$('smooth').onchange=window.onresize=refresh
$('swap').onclick=()=>{let [a,b]=panes.map(p=>p.sel);[a.value,b.value]=[b.value,a.value];refresh()}
$('solo').onclick=()=>{$('solo').textContent=$('maps').classList.toggle('solo')?'Two maps':'Single map';refresh()}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('loc').textContent);$('copy').textContent='Copied'}catch{let r=document.createRange();r.selectNodeContents($('loc'));getSelection().removeAllRanges();getSelection().addRange(r);$('copy').textContent='Press ⌘C / Ctrl+C'}setTimeout(()=>$('copy').textContent='Copy lat/lon',2200)}
$('kml').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>Konza Prairie</name><Point><coordinates>'+coord.join(',')+',0</coordinates></Point></Placemark></kml>'],{type:'application/vnd.google-earth.kml+xml'}));a.download='Konza-center.kml';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
refresh()
