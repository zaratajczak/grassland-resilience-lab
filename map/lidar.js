(function () {
  'use strict';
  const tabs = Array.from(document.querySelectorAll('[data-map-tab]'));
  if (!tabs.length) return;
  let lidarMap;

  function showViewer(name, updateHash) {
    tabs.forEach(tab => {
      const selected = tab.dataset.mapTab === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    });
    if (updateHash) history.replaceState(null, '', '#' + (name === 'lidar' ? 'vegetation-height' : 'landcover-map'));
    requestAnimationFrame(() => {
      if (name === 'lidar') initLidar();
      else if (window.initKonzaMap) window.initKonzaMap();
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => showViewer(tab.dataset.mapTab, true));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next !== undefined) {
        event.preventDefault();
        tabs[next].focus();
        showViewer(tabs[next].dataset.mapTab, true);
      }
    });
  });
  window.addEventListener('hashchange', () => showViewer(location.hash === '#vegetation-height' ? 'lidar' : 'landcover', false));
  showViewer(location.hash === '#vegetation-height' ? 'lidar' : 'landcover', false);

  function initLidar() {
    const element = document.getElementById('lidar-map');
    if (!element || !element.offsetWidth || !window.L || !window.KONZA_DATA) return;
    if (lidarMap) { lidarMap.invalidateSize(); return; }
    element.replaceChildren();
    const data = window.KONZA_DATA;
    const bounds = L.latLngBounds(data.bounds);
    // One map keeps both years aligned during pan and zoom. Each image is
    // clipped at the divider; transparent pixels reveal the no-data background.
    const map = lidarMap = L.map(element, {
      scrollWheelZoom: false, minZoom: 12, maxZoom: 19, zoomAnimation: false
    });
    map.createPane('canopy2020').style.zIndex = 250;
    map.createPane('canopy2024').style.zIndex = 260;
    map.createPane('lidarWatersheds').style.zIndex = 400;
    map.createPane('lidarGrazers').style.zIndex = 450;
    map.getPane('lidarGrazers').style.pointerEvents = 'none';
    const status = document.getElementById('lidar-status');
    const loaded = new Set();
    let failed = false;
    const images = [2020, 2024].map(year => {
      const layer = L.imageOverlay('map/lidar/chm-' + year + '.webp', bounds, {
        pane: 'canopy' + year, alt: year + ' canopy height at Konza Prairie',
        attribution: 'NEON canopy height (2020 & 2024); mosaics supplied by Zak Ratajczak'
      });
      layer.on('load', () => {
        loaded.add(year);
        if (loaded.size === 2 && !failed) { status.textContent = ''; status.hidden = true; }
        updateClip();
      });
      layer.on('error', () => {
        failed = true;
        status.hidden = false;
        status.textContent = 'The ' + year + ' canopy-height image could not load. Please reload this page.';
      });
      return layer.addTo(map);
    });

    const watersheds = L.geoJSON(data.watersheds, {
      pane: 'lidarWatersheds',
      style: {color: '#263c36', weight: 1, opacity: .8, fillOpacity: 0},
      onEachFeature(feature, layer) {
        const p = feature.properties;
        const tooltip = document.createElement('span');
        tooltip.textContent = p.name + ' · Long-term fire interval: ' + p.fire;
        layer.bindTooltip(tooltip, {sticky: true});
        const popup = document.createElement('div');
        const heading = document.createElement('strong');
        heading.textContent = 'Watershed ' + p.name;
        popup.append(heading, document.createElement('br'),
          document.createTextNode('Long-term fire interval: ' + p.fire),
          document.createElement('br'), document.createTextNode('Grazing: ' + p.grazer));
        const note = document.createElement('p');
        note.textContent = p.fire_note;
        popup.append(note);
        layer.bindPopup(popup);
        layer.on('mouseover', () => layer.setStyle({weight: 2.5}));
        layer.on('mouseout', () => layer.setStyle({weight: 1}));
      }
    }).addTo(map);
    const grazing = L.layerGroup([
      L.geoJSON(data.grazers, {pane: 'lidarGrazers', interactive: false,
        style: {color: '#fff', weight: 5, fill: false, opacity: .9}}),
      L.geoJSON(data.grazers, {pane: 'lidarGrazers', interactive: false,
        style: feature => ({color: feature.properties.grazer === 'Bison' ? '#8d238b' : '#1459bd',
          weight: 2.8, fill: false, dashArray: feature.properties.grazer === 'Bison' ? null : '9 6'})})
    ]);
    [['watersheds', watersheds], ['grazing', grazing]].forEach(([id, layer]) => {
      document.getElementById('lidar-' + id).addEventListener('change', event => {
        if (event.target.checked) layer.addTo(map);
        else map.removeLayer(layer);
        if (id === 'grazing') document.getElementById('lidar-grazer-key').hidden = !event.target.checked;
      });
    });

    const slider = document.getElementById('lidar-swipe');
    const divider = document.getElementById('lidar-divider');
    const stage = document.getElementById('lidar-stage');
    const modes = Array.from(document.querySelectorAll('[data-lidar-mode]'));
    let mode = 'compare';
    function updateClip() {
      const left = images[0].getElement();
      const right = images[1].getElement();
      if (!left || !right) return;
      const nw = map.latLngToContainerPoint(bounds.getNorthWest());
      const se = map.latLngToContainerPoint(bounds.getSouthEast());
      const dividerX = map.getSize().x * Number(slider.value) / 100;
      const fraction = Math.max(0, Math.min(1, (dividerX - nw.x) / (se.x - nw.x)));
      const percent = mode === '2020' ? 100 : mode === '2024' ? 0 : fraction * 100;
      left.style.clipPath = 'inset(0 ' + (100 - percent) + '% 0 0)';
      right.style.clipPath = 'inset(0 0 0 ' + percent + '%)';
      divider.style.left = slider.value + '%';
      document.getElementById('lidar-swipe-value').value = slider.value + '%';
      slider.setAttribute('aria-valuetext', slider.value + '% of the view shows 2020; ' + (100 - Number(slider.value)) + '% shows 2024');
    }
    modes.forEach(button => button.addEventListener('click', () => {
      mode = button.dataset.lidarMode;
      modes.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      divider.hidden = mode !== 'compare';
      document.getElementById('lidar-swipe-control').hidden = mode !== 'compare';
      document.getElementById('lidar-label-2020').hidden = mode === '2024';
      document.getElementById('lidar-label-2024').hidden = mode === '2020';
      updateClip();
    }));
    slider.addEventListener('input', updateClip);

    // The native range above the map provides keyboard access. The matching
    // on-map handle supports mouse and touch dragging without panning the map.
    let dragging = false;
    function moveDivider(event) {
      if (!dragging) return;
      const rect = stage.getBoundingClientRect();
      slider.value = String(Math.round(Math.max(0, Math.min(100, 100 * (event.clientX - rect.left) / rect.width))));
      updateClip();
    }
    divider.addEventListener('pointerdown', event => {
      event.preventDefault();
      dragging = true;
      map.dragging.disable();
      divider.setPointerCapture(event.pointerId);
      moveDivider(event);
    });
    divider.addEventListener('pointermove', moveDivider);
    function stopDragging() { dragging = false; map.dragging.enable(); }
    divider.addEventListener('pointerup', stopDragging);
    divider.addEventListener('pointercancel', stopDragging);
    divider.addEventListener('lostpointercapture', stopDragging);

    function reset() { map.fitBounds(bounds, {padding: [20, 20]}); }
    document.getElementById('lidar-reset').addEventListener('click', reset);
    map.setMaxBounds(bounds.pad(.5));
    map.options.maxBoundsViscosity = .8;
    map.on('move zoom resize', updateClip);
    L.control.scale({imperial: false, position: 'bottomleft', maxWidth: 130}).addTo(map);
    window.addEventListener('resize', () => map.invalidateSize());
    reset();
    updateClip();
  }
})();
