const results=(()=>{
class Buffer extends Uint8Array{
 static from(v){return new Buffer(typeof v==='string'?new TextEncoder().encode(v):v)}
 static alloc(n){return new Buffer(n)}
 static concat(list){let b=new Buffer(list.reduce((n,v)=>n+v.length,0)),i=0;for(let v of list){b.set(v,i);i+=v.length}return b}
 copy(dst,offset=0,start=0){dst.set(this.subarray(start),offset)}
 write(s,i,n){new TextEncoder().encodeInto(s,this.subarray(i,n==null?undefined:i+n))}
 writeUInt32LE(v,i=0){new DataView(this.buffer).setUint32(i,v,true)}
 writeInt32LE(v,i=0){new DataView(this.buffer).setInt32(i,v,true)}
 writeInt32BE(v,i=0){new DataView(this.buffer).setInt32(i,v,false)}
 writeUInt16LE(v,i=0){new DataView(this.buffer).setUint16(i,v,true)}
 writeDoubleLE(v,i=0){new DataView(this.buffer).setFloat64(i,v,true)}
}
function crc32(data){let c=-1;for(let x of data){c^=x;for(let j=0;j<8;j++)c=c&1?(c>>>1)^0xedb88320:c>>>1}return (~c)>>>0}
const buf=Buffer.alloc,cat=Buffer.concat
function zip(files){
 let parts=[],index=[],pos=0
 for(let [file,bytes] of Object.entries(files)){
  let name=Buffer.from(file),data=Buffer.from(bytes),compressed=data,h=buf(30),i=buf(46)
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0,8);let now=new Date()
  h.writeUInt16LE(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate(),12)
  h.writeUInt32LE(crc32(data),14);h.writeUInt32LE(compressed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(name.length,26)
  i.writeUInt32LE(0x02014b50);i.writeUInt16LE(20,4);h.copy(i,6,4);i.writeUInt32LE(pos,42)
  parts.push(h,name,compressed);index.push(i,name);pos+=30+name.length+compressed.length
 }
 let end=buf(22),idx=cat(index);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(index.length/2,8);end.writeUInt16LE(index.length/2,10);end.writeUInt32LE(idx.length,12);end.writeUInt32LE(pos,16)
 return cat([...parts,idx,end])
}
function shapes(files,name,features){
 const base='Shapefiles/'+name+'.',records=[],idx=[],all=[Infinity,Infinity,-Infinity,-Infinity]
 let pos=100
 function box(b,i,bounds){bounds.forEach((n,j)=>b.writeDoubleLE(n,i+8*j))}
 for(let f of features){
  let parts=f.geometry.coordinates.flatMap(poly=>poly.map((ring,j)=>[...ring].reverse()))
  let points=parts.flat(),bb=[Infinity,Infinity,-Infinity,-Infinity]
  for(let p of points)for(let k=0;k<2;k++){bb[k]=Math.min(bb[k],p[k]);bb[k+2]=Math.max(bb[k+2],p[k+2])}
  bb.forEach((n,k)=>all[k]=k<2?Math.min(all[k],n):Math.max(all[k],n))
  let b=buf(52+parts.length*4+points.length*16),ix=buf(8)
  ix.writeInt32BE(pos/2);ix.writeInt32BE((b.length-8)/2,4);ix.copy(b);b.writeInt32BE(records.length+1)
  b.writeInt32LE(5,8);box(b,12,bb);b.writeInt32LE(parts.length,44);b.writeInt32LE(points.length,48)
  let n=0;parts.forEach((r,j)=>{b.writeInt32LE(n,52+4*j);n+=r.length})
  points.forEach((p,j)=>box(b,52+4*parts.length+j*16,p))
  records.push(b);idx.push(ix);pos+=b.length
 }
 function header(len){let h=buf(100);h.writeInt32BE(9994);h.writeInt32BE(len/2,24);h.writeInt32LE(1000,28);h.writeInt32LE(5,32);if(features.length)box(h,36,all);return h}
 files[base+'shp']=cat([header(pos),...records]);files[base+'shx']=cat([header(100+8*idx.length),...idx])
 let fields={plot_id:64,year:4,watershed:32,observer:32,id:80,veg_type:20,status:10,area_m2:-19,woody_pct:-15,radius_m:-14,overlap:6,modified:28,notes:240}
 let entries=Object.entries(fields),len=33+32*entries.length,width=1+entries.reduce((n,[k,w])=>n+Math.abs(w),0),d=buf(len+width*features.length+1),now=new Date()
 d.set([3,now.getFullYear()-1900,now.getMonth()+1,now.getDate()]);d.writeUInt32LE(features.length,4);d.writeUInt16LE(len,8);d.writeUInt16LE(width,10)
 entries.forEach(([k,w],i)=>{let a=32+i*32;d.write(k,a);d[a+11]=w<0?78:67;d[a+16]=Math.abs(w);d[a+17]=w<0?6:0})
 d[len-1]=13;d.fill(32,len);d[d.length-1]=26
 features.forEach((f,i)=>{let off=len+width*i+1;for(let [k,w] of entries){let v=f.properties[k];if(v!=null)d.write(w<0?v.toFixed(6).padStart(-w):String(v),off,Math.abs(w),'utf8');off+=Math.abs(w)}})
 files[base+'dbf']=d;files[base+'cpg']='UTF-8';files[base+'prj']='GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]'
}
function csv(rows,cols=Object.keys(rows[0])){
 let cell=x=>x==null?'NA':typeof x==='number'?String(+x.toFixed(9)):'"'+String(x).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"'
 return [cols.join(','),...rows.map(r=>cols.map(c=>cell(r[c])).join(','))].join('\r\n')+'\r\n'
}
const esc=x=>String(x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function kml(groups){
 let text='<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
 for(let [key,ff] of Object.entries(groups)){
 text+='<Folder><name>'+key+'</name><visibility>'+(key==='original'?0:1)+'</visibility>'
 for(let y of new Set(ff.map(f=>f.properties.year))){
 text+='<Folder><name>'+y+'</name></Folder>'.replace('</Folder>','')
 for(let type of ['Plot','Shrub','Tree','Uncertain woody']){
 let subset=ff.filter(f=>f.properties.year===y&&f.properties.veg_type===type)
 if(!subset.length)continue
 text+='<Folder><name>'+type+'</name>'
 for(let f of subset){
 let p=f.properties,color=({Plot:'ffffff',Shrub:'3baeef',Tree:'8bdb3b','Uncertain woody':'f5a5d9'})[type]
 text+='<Placemark><name>'+esc(p.watershed)+' · '+p.plot_no+' · '+type+'</name><Style><LineStyle><color>ff'+color+'</color><width>2</width></LineStyle><PolyStyle><color>'+(type==='Plot'?'00':'77')+color+'</color></PolyStyle></Style><ExtendedData>'+Object.entries(p).map(([k,v])=>'<Data name="'+k+'"><value>'+esc(v??'')+'</value></Data>').join('')+'</ExtendedData><MultiGeometry>'
 for(let poly of f.geometry.coordinates)text+='<Polygon>'+poly.map((ring,j)=>{let tag=j?'innerBoundaryIs':'outerBoundaryIs';return '<'+tag+'><LinearRing><coordinates>'+ring.map(p=>p.join(',')).join(' ')+'</coordinates></LinearRing></'+tag+'>'}).join('')+'</Polygon>'
 text+='</MultiGeometry></Placemark>'
 }
 text+='</Folder>'
 }
 text+='</Folder>'
 }
 text+='</Folder>'
 }
 return text+'</Document></kml>'
}
function orient(r,j){
 let v=r.slice(),[x,y]=v[0]
 if(v.at(-1)[0]!==x||v.at(-1)[1]!==y)v.push(v[0])
 let a=v.slice(1).reduce((s,q,k)=>s+(v[k][0]-x)*(q[1]-y)-(q[0]-x)*(v[k][1]-y),0)
 if((a<0)!==(j>0))v.reverse()
 return v.map(lonlat)
}
function results(db,observer,id){
 let groups={plots:[],original:[],clipped:[]},rows=[],attributes=[]
 function feature(group,g,p){groups[group].push({type:'Feature',properties:{layer:group,...p},geometry:{type:'MultiPolygon',coordinates:g.map(poly=>poly.map(orient))}})}
 for(let [i,p] of db.plots.entries()){
 if(!db.years.every(y=>["zero","unclear","done"].includes(p.obs[y]?.status)))throw Error('Incomplete')
 let watershed=basin(p),plot_m2=size(p),[longitude,latitude]=lonlat(p.center)
 for(let y of db.years){
 let a=p.obs[y],s=stats(p,a),missing=a.status==='unclear',common={plot_id:p.id,plot_no:i+1,year:y,watershed,observer,status:a.status,shape:p.ring?'polygon':'circle',radius_m:p.ring?null:p.radius},row={...common,plot_m2,longitude,latitude,easting:p.center[0],northing:p.center[1],pixel_m:layers[y][2],woody_pct:s.pct,woody_m2:missing?null:s.total,overlap:!!s.flags.size,modified:a.modified,notes:a.notes}
 for(let [k,name] of Object.entries({sh:'shrub',tr:'tree',un:'uncertain'})){
 let g=s.gs.filter((_,j)=>a.polys[j].type===k),m=g.length?area(pc.union(...g)):0
 row[name+'_m2']=missing?null:m;row[name+'_pct']=missing?null:Math.min(100,100*m/plot_m2);row[name+'_n']=missing?null:g.length
 }
 rows.push(row);feature('plots',[[boundary(p)]],{...row,id:p.id+'-'+y,veg_type:'Plot',area_m2:plot_m2})
 a.polys.forEach((c,j)=>{
 let attrs={...common,id:c.id,veg_type:labels[c.type],original_m2:areaOf(c.ring),clipped_m2:area(s.gs[j]),overlap:s.flags.has(j),modified:c.modified,method:c.method,notes:c.notes}
 attributes.push(attrs);feature('original',[[c.ring]],{...attrs,area_m2:attrs.original_m2});feature('clipped',s.gs[j],{...attrs,area_m2:attrs.clipped_m2})
 })
 }}
 let k=kml(groups),files={'Woody_Cover.csv':csv(rows),'Polygon_Attributes.csv':csv(attributes,Object.keys(attributes[0]||{plot_id:1,plot_no:1,year:1,watershed:1,observer:1,status:1,shape:1,radius_m:1,id:1,veg_type:1,original_m2:1,clipped_m2:1,overlap:1,modified:1,method:1,notes:1})),'Konza.kml':k,'Konza.kmz':zip({'doc.kml':k}),'Project.json':JSON.stringify(db),'Metadata.txt':`Konza tracing pilot v3 | Receipt ${id}
One row per plot and year. Percent cover uses union within group and across all groups, including uncertain woody. Group percentages may sum above total where groups overlap. Counts are drawn polygons. NA indicates unclear imagery or inapplicable fields. Zero means assessed absence. Areas in square metres measured in NAD83 UTM 14N (EPSG 26914). Circles have 720 boundary segments, denominator pi r². Polygon reference point is bounding box center. Longitude/latitude and spatial files use approximate geographic coordinates for display. Project.json preserves projected vertices. Shapefile notes limited to 240 bytes. Full notes in JSON. Original and clipped layers represent the same crowns. Do not add them together. Historical USDA mosaics 1939, 1962, 1978 and NAIP 2019, 2021. Years from source names. Check shifts and imagery gaps. No automatic image alignment correction. 2023 is a coarse reference only. GIS032 watershed outlines.`}
 for(let [name,ff] of Object.entries(groups)){shapes(files,name,ff);files[name+'.geojson']=JSON.stringify({type:'FeatureCollection',features:ff})}
 return {files,pack:()=>zip(files)}
}
return results})()