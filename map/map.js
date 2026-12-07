(function () {
  let map;
  window.initKonzaMap = function () {
    const element = document.getElementById('konza-map');
    if (!element || element.offsetWidth === 0 || !window.L || !window.KONZA_DATA) return;
    if (map) { map.invalidateSize(); return; }
    element.replaceChildren();
    const data = window.KONZA_DATA;
    map = L.map(element, {scrollWheelZoom:false, minZoom:12, maxZoom:19, attributionControl:true});
    map.createPane('vegetationTexture').style.zIndex = 275;
    map.createPane('aerialImagery').style.zIndex = 250;
    map.createPane('landCover').style.zIndex = 300;
    map.createPane('canopyHeight').style.zIndex = 350;
    map.createPane('watershedOutlines').style.zIndex = 400;
    const assets = window.KONZA_ASSETS || {hillshade:'map/hillshade.webp', landcover:'map/landcover.png'};
    const aerial = L.imageOverlay(assets.aerial || 'map/naip-2023.webp', data.bounds, {pane:'aerialImagery', attribution:'USDA NAIP aerial imagery (2023); mosaic supplied by Zak Ratajczak'});
    const hillshade = L.imageOverlay(assets.hillshade, data.bounds, {pane:'vegetationTexture', attribution:'LiDAR canopy hillshade: supplied veg_vis layer'});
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
    window.addEventListener('resize',()=>map.invalidateSize());
  };
  window.addEventListener('hashchange',()=>requestAnimationFrame(window.initKonzaMap));
  requestAnimationFrame(window.initKonzaMap);
})();
