(function () {
  let map;
  window.initKonzaMap = function () {
    const element = document.getElementById('konza-map');
    if (!element || element.offsetWidth === 0 || !window.L || !window.KONZA_DATA) return;
    if (map) { map.invalidateSize(); return; }
    element.replaceChildren();
    const data = window.KONZA_DATA;
    map = L.map(element, {scrollWheelZoom:false, minZoom:12, maxZoom:19, attributionControl:true});
    map.createPane('vegetationTexture').style.zIndex = 200;
    map.createPane('aerialImagery').style.zIndex = 250;
    map.createPane('landCover').style.zIndex = 300;
    map.createPane('canopyHeight').style.zIndex = 350;
    map.createPane('watershedOutlines').style.zIndex = 400;
    const assets = window.KONZA_ASSETS || {hillshade:'map/hillshade.webp', landcover:'map/landcover.png'};
    const aerial = L.imageOverlay(assets.aerial || 'map/naip-2023.webp', data.bounds, {pane:'aerialImagery', attribution:'USDA NAIP aerial imagery (2023)'});
    const hillshade = L.imageOverlay(assets.hillshade, data.bounds, {pane:'vegetationTexture', attribution:'3D canopy structure: NEON LiDAR-derived hillshade'});
    const landcover = L.imageOverlay(assets.landcover, data.bounds, {pane:'landCover', opacity:0.70, className:'categorical-raster', attribution:'Land cover: Noble & Ratajczak (2025)'});
    // Keep texture and classification together; 30% transparency reveals the texture.
    const landcoverWithTexture = L.layerGroup([hillshade, landcover]).addTo(map);
    // Split at the center row in projected coordinates; no image resampling.
    const southWest = L.latLng(data.bounds[0]), northEast = L.latLng(data.bounds[1]);
    const middleY = (L.CRS.EPSG3857.project(southWest).y + L.CRS.EPSG3857.project(northEast).y) / 2;
    const middleLat = L.CRS.EPSG3857.unproject(L.point(0, middleY)).lat;
    const canopyOptions = {pane:'canopyHeight', className:'native-canopy-raster', alt:'NEON canopy height, 2024', attribution:'NEON canopy height (2024); supplied mosaic, coverage provisional'};
    const canopyImages = [
      L.imageOverlay(assets.canopyNorth || 'map/lidar/chm-2024-native-north.webp', [[middleLat, southWest.lng], data.bounds[1]], canopyOptions),
      L.imageOverlay(assets.canopySouth || 'map/lidar/chm-2024-native-south.webp', [data.bounds[0], [middleLat, northEast.lng]], canopyOptions)
    ];
    const canopy = L.layerGroup(canopyImages);
    const watersheds = L.geoJSON(data.watersheds, {
      pane:'watershedOutlines',
      style:{color:'#212829',weight:1,opacity:0.95,fillColor:'#ffffff',fillOpacity:0},
      onEachFeature(feature, layer) {
        const name = document.createElement('span'); name.textContent = feature.properties.name+' · Long-term fire interval: '+feature.properties.fire;
        layer.bindTooltip(name, {sticky:true});
        const popup = document.createElement('div');
        const title = document.createElement('strong');title.textContent = 'Watershed '+feature.properties.name;
        popup.append(title,document.createElement('br'),document.createTextNode('Long-term fire interval: '+feature.properties.fire),document.createElement('br'),document.createTextNode('Grazing: '+feature.properties.grazer));
        const note=document.createElement('p');note.textContent=feature.properties.fire_note;popup.append(note);
        layer.bindPopup(popup);
        layer.on('mouseover',()=>layer.setStyle({weight:3}));
        layer.on('mouseout',()=>layer.setStyle({weight:1}));
      }
    }).addTo(map);
    map.createPane('grazingPerimeters').style.zIndex = 450;
    map.getPane('grazingPerimeters').style.pointerEvents = 'none';
    const grazing = L.layerGroup([
      L.geoJSON(data.grazers,{pane:'grazingPerimeters',interactive:false,style:{color:'#fff',weight:5,fill:false,opacity:0.85}}),
      L.geoJSON(data.grazers,{pane:'grazingPerimeters',interactive:false,style:f=>({color:f.properties.grazer==='Bison'?'#8d238b':'#1459bd',weight:2.8,fill:false,opacity:1,dashArray:f.properties.grazer==='Bison'?null:'9 6'})})
    ]).addTo(map);
    const bounds = L.latLngBounds(data.bounds);
    function reset(){map.fitBounds(bounds,{padding:[20,20]});}
    map.setMaxBounds(bounds.pad(0.5));
    map.options.maxBoundsViscosity = 0.8;
    reset();
    L.control.scale({imperial:false,position:'bottomleft',maxWidth:130}).addTo(map);
    [['landcover',landcoverWithTexture],['aerial',aerial],['canopy',canopy]].forEach(([id,layer])=>{
      // Match controls to the visible layers if a browser restores old form values.
      document.getElementById('map-'+id).checked = map.hasLayer(layer);
      if (id === 'canopy') document.getElementById('canopy-legend').hidden = !map.hasLayer(layer);
      document.getElementById('map-'+id).addEventListener('change',e=>{
        e.target.checked ? layer.addTo(map) : map.removeLayer(layer);
        if (id === 'canopy') document.getElementById('canopy-legend').hidden = !e.target.checked;
      });
    });
    document.getElementById('map-reset').addEventListener('click',reset);
    [hillshade,aerial,landcover,...canopyImages].forEach(layer=>layer.on('error',()=>{
      document.querySelector('.map-hint').textContent='A map image could not load. Please reload this page.';
    }));
    // Export only the rendered viewport. No new data, coordinates, or analysis are provided.
    const exportPanel = document.createElement('details');
    exportPanel.className = 'map-export';
    exportPanel.innerHTML = '<summary><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg><span>Download map figure</span></summary><div class="map-export-fields"><label>Figure title<input id="map-export-title" type="text" maxlength="120" value="Konza Prairie"></label><label>File name<input id="map-export-filename" type="text" maxlength="100" value="konza-map.png"></label><button type="button" id="map-export-button"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>Download PNG</button></div><p>Exports the current map extent, visible layers and transparency, with a legend, scale bar, north arrow and source credits.</p><p id="map-export-status" role="status" aria-live="polite"></p>';
    element.insertAdjacentElement('afterend', exportPanel);
    // Map-face shortcut opens the same title and filename controls.
    const exportControl=L.control({position:'topright'});
    exportControl.onAdd=function(){
      const holder=L.DomUtil.create('div','map-export-control');
      const button=L.DomUtil.create('button','map-export-shortcut',holder);
      button.type='button';button.innerHTML="<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4\"/></svg>"+'<span>Download map</span>';
      button.setAttribute('aria-label','Download map figure — open export options');
      L.DomEvent.disableClickPropagation(holder);L.DomEvent.disableScrollPropagation(holder);
      button.addEventListener('click',()=>{exportPanel.open=true;exportPanel.scrollIntoView({block:'nearest'});document.getElementById('map-export-title').focus({preventScroll:true});});
      return holder;
    };
    exportControl.addTo(map);
    const exportButton = document.getElementById('map-export-button');
    const exportStatus = document.getElementById('map-export-status');
    const text = (ctx, value, x, y, font, color='#233b32') => {ctx.font=font;ctx.fillStyle=color;ctx.fillText(value,x,y);};
    function wrapText(ctx, value, maxWidth, font) {
      ctx.font=font; const lines=[];let line='';
      for (const word of value.split(/\s+/)) {
        if (line && ctx.measureText(line+' '+word).width>maxWidth) {lines.push(line);line='';}
        if(ctx.measureText(word).width>maxWidth){for(const char of word){if(ctx.measureText(line+char).width>maxWidth){lines.push(line);line='';}line+=char;}}
        else line+=(line?' ':'')+word;
      }
      if(line)lines.push(line);return lines;
    }
    exportButton.addEventListener('click', async () => {
      exportButton.disabled=true;exportStatus.textContent='Preparing figure…';
      try {
        // Wait until the current map view is settled; do not modify it.
        map.stop();
        const rasterLayers=[hillshade,aerial,landcover,...canopyImages].filter(layer=>map.hasLayer(layer)&&layer.options.opacity!==0);
        const rasters=rasterLayers.map(layer=>({layer,img:layer.getElement()}));
        // drawImage can use a loaded raster even when the browser declines
        // to hold both full-resolution canopy tiles in its decode cache.
        for (const {img} of rasters) {
          if (!img) throw Error('A map layer is not ready.');
          if (!img.complete) await new Promise(resolve => {
            const finish = () => {
              img.removeEventListener('load', finish);
              img.removeEventListener('error', finish);
              resolve();
            };
            img.addEventListener('load', finish);
            img.addEventListener('error', finish);
          });
          if (!img.naturalWidth) throw Error('A map layer failed to load.');
        }
        const size=map.getSize(), w=size.x,h=size.y;
        if(w<100||h<100)throw Error('The map is not visible.');
        const pad=18, maxWidth=w-2*pad, scale=2;
        const title=document.getElementById('map-export-title').value.trim();
        const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
        const titleLines=wrapText(ctx,title,maxWidth,'600 24px Georgia');
        const header=titleLines.length?titleLines.length*30+22:0;
        const entries=[];
        if(map.hasLayer(landcover)&&landcover.options.opacity!==0) entries.push(['#329b99','Grassland / herbaceous'],['#ffffff','Shrubs'],['#414548','Deciduous trees'],['#e58b32','Junipers / evergreen trees'],['#f2cbd8','Other']);
        if(map.hasLayer(watersheds))entries.push(['#212829','Watersheds','line']);
        if(map.hasLayer(grazing))entries.push(['#8d238b','Bison','line'],['#1459bd','Research cattle','dash']);
        ctx.font='15px Arial';const rows=[];let row=[],rowWidth=0;
        for(const entry of entries){const ew=ctx.measureText(entry[1]).width+46;if(row.length&&rowWidth+ew>maxWidth){rows.push(row);row=[];rowWidth=0;}row.push({entry,width:ew});rowWidth+=ew;}if(row.length)rows.push(row);
        const credits=[];
        const landcoverVisible=map.hasLayer(landcover)&&landcover.options.opacity!==0;
        if(map.hasLayer(aerial))credits.push('USDA NAIP (2023)');
        if(map.hasLayer(hillshade))credits.push('3D canopy structure: NEON LiDAR; Nippert-Churchman et al. (2026), doi:10.1002/eap.70341');
        if(map.hasLayer(canopy))credits.push('Canopy height (2024): NEON LiDAR, DP3.30015.001');
        if(map.hasLayer(watersheds))credits.push('Watershed boundaries: GIS032');
        if(map.hasLayer(grazing))credits.push('Konza grazing perimeters');
        const creditLines=credits.length?wrapText(ctx,credits.join(' · '),maxWidth,'12px Arial'):[];
        const citationLines=landcoverVisible?[...wrapText(ctx,"Land cover (2020): Noble, B., and Z. Ratajczak. 2025. Combining Open-Source Machine Learning and Publicly Available Aerial Data (NAIP and NEON) to Achieve High-Resolution High-Accuracy Remote Sensing of Grass–Shrub–Tree Mosaics. Remote Sensing 17(13): 2224.",maxWidth,'12px Arial'),...wrapText(ctx,"https://doi.org/10.3390/rs17132224",maxWidth,'12px Arial')]:[];
        const canopyLegendHeight=map.hasLayer(canopy)?50:0;
        const footer=22+canopyLegendHeight+rows.length*26+(creditLines.length+citationLines.length)*16+15;
        canvas.width=w*scale;canvas.height=(header+h+footer)*scale;ctx.scale(scale,scale);
        ctx.fillStyle='#fff';ctx.fillRect(0,0,w,header+h+footer);
        titleLines.forEach((line,i)=>text(ctx,line,pad,30+i*30,'600 24px Georgia'));
        ctx.save();ctx.translate(0,header);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
        ctx.fillStyle=getComputedStyle(element).backgroundColor;ctx.fillRect(0,0,w,h);
        const rect=element.getBoundingClientRect(), left=rect.left+element.clientLeft, top=rect.top+element.clientTop;
        for(const {layer,img} of rasters){const r=img.getBoundingClientRect();ctx.globalAlpha=Number(getComputedStyle(img).opacity);ctx.imageSmoothingEnabled=layer!==landcover && !canopyImages.includes(layer);ctx.drawImage(img,r.left-left,r.top-top,r.width,r.height);}
        ctx.globalAlpha=1;ctx.imageSmoothingEnabled=true;
        // Draw the same SVG geometry already visible in Leaflet, preserving its clipping and style.
        for(const paneName of ['watershedOutlines','grazingPerimeters']){
          for(const path of map.getPane(paneName).querySelectorAll('svg path')){
            const d=path.getAttribute('d'),m=path.getScreenCTM();if(!d||!m)continue;
            const style=getComputedStyle(path);if(style.display==='none'||style.visibility==='hidden')continue;
            ctx.save();ctx.transform(m.a,m.b,m.c,m.d,m.e-left,m.f-top);
            const p=new Path2D(d);ctx.lineJoin=style.strokeLinejoin;ctx.lineCap=style.strokeLinecap;
            if(style.fill!=='none'&&Number(style.fillOpacity)>0){ctx.fillStyle=style.fill;ctx.globalAlpha=Number(style.fillOpacity)*Number(style.opacity);ctx.fill(p,style.fillRule==='evenodd'?'evenodd':'nonzero');}
            if(style.stroke!=='none'){ctx.strokeStyle=style.stroke;ctx.lineWidth=parseFloat(style.strokeWidth)||1;ctx.globalAlpha=Number(style.strokeOpacity)*Number(style.opacity);ctx.setLineDash(style.strokeDasharray==='none'?[]:style.strokeDasharray.split(/[ ,]+/).map(parseFloat));ctx.stroke(p);}ctx.restore();
          }
        }
        // North-up Web Mercator: the arrow is true north, scale is local to the view center.
        const arrowX=w-30;ctx.fillStyle='rgba(255,255,255,.94)';ctx.fillRect(w-53,10,43,78);
        ctx.textAlign='center';text(ctx,'N',arrowX,27,'bold 14px Arial','#222');
        ctx.fillStyle='#222';ctx.beginPath();ctx.moveTo(arrowX,34);ctx.lineTo(arrowX-9,62);ctx.lineTo(arrowX,56);ctx.lineTo(arrowX+9,62);ctx.closePath();ctx.fill();text(ctx,'S',arrowX,79,'12px Arial','#222');ctx.textAlign='left';
        const mPerPx=map.distance(map.containerPointToLatLng([w/2,h/2]),map.containerPointToLatLng([w/2+100,h/2]))/100;
        const limit=mPerPx*Math.min(130,w*.32), unit=10**Math.floor(Math.log10(limit));const meters=([5,2,1].find(n=>n*unit<=limit)||1)*unit;
        const bar=meters/mPerPx, bx=15, by=h-20;
        ctx.fillStyle='rgba(255,255,255,.94)';ctx.fillRect(bx-6,by-27,Math.max(bar+12,70),35);
        text(ctx,meters>=1000?`${meters/1000} km`:`${meters} m`,bx,by-10,'12px Arial','#222');ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(bx,by-5);ctx.lineTo(bx,by);ctx.lineTo(bx+bar,by);ctx.lineTo(bx+bar,by-5);ctx.stroke();
        ctx.font='600 12px Arial';const brand='Grassland Resilience Lab';const bw=ctx.measureText(brand).width+18;ctx.fillStyle='rgba(255,255,255,.94)';ctx.fillRect(w-bw-10,h-34,bw,24);text(ctx,brand,w-bw-1,h-18,'600 12px Arial','#173e34');
        ctx.restore();
        ctx.strokeStyle='#aab4ab';ctx.lineWidth=1;ctx.strokeRect(.5,header+.5,w-1,h-1);
        let y=header+h+19;
        for(const r of rows){let x=pad;for(const {entry:[color,label,kind],width} of r){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.5;if(kind){ctx.setLineDash(kind==='dash'?[6,4]:[]);ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x+24,y-4);ctx.stroke();ctx.setLineDash([]);}else{ctx.fillRect(x,y-13,14,14);ctx.strokeStyle='#939991';ctx.lineWidth=1;ctx.strokeRect(x,y-13,14,14);}text(ctx,label,x+(kind?30:21),y,'15px Arial');x+=width;}y+=26;}
        if(map.hasLayer(canopy)){
          const end=Math.min(w-pad,pad+360);
          const gradient=ctx.createLinearGradient(pad,0,end,0);
          const ramp=getComputedStyle(document.querySelector('.canopy-gradient')).backgroundImage;
          const colors=ramp.match(/rgb\([^)]+\)/g) || ['#440154','#3b528b','#21918c','#5ec962','#fde725'];
          colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
          text(ctx,'Canopy height (2024, m)',pad,y,'14px Arial');
          ctx.fillStyle=gradient;ctx.fillRect(pad,y+5,end-pad,10);
          for(let tick=0;tick<=5;tick++)text(ctx,tick===5?'5+':String(tick),pad+tick*(end-pad-14)/5,y+30,'12px Arial');
          y+=canopyLegendHeight;
        }
        creditLines.forEach((line,i)=>text(ctx,line,pad,y+i*16,'12px Arial','#52645a'));
        y+=creditLines.length*16;
        citationLines.forEach((line,i)=>text(ctx,line,pad,y+i*16,'12px Arial','#334b40'));
        const filename=(document.getElementById('map-export-filename').value.trim().replace(/[^a-zA-Z0-9._ -]/g,'-').replace(/\.png$/i,'').replace(/^\.+/,'')||'konza-map')+'.png';
        const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not encode PNG.')),'image/png'));
        const url=URL.createObjectURL(blob), link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        exportStatus.textContent='PNG prepared ('+canvas.width+' × '+canvas.height+' pixels).';
      }catch(error){exportStatus.textContent='Could not export the map. '+error.message;}
      finally{exportButton.disabled=false;}
    });

    window.addEventListener('resize',()=>map.invalidateSize());
  };
  window.addEventListener('hashchange',()=>requestAnimationFrame(window.initKonzaMap));
  requestAnimationFrame(window.initKonzaMap);
})();
