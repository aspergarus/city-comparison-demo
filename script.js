let map;
let lastBounds = null; // track where to place the next city


document.addEventListener('DOMContentLoaded', function () {
  main();
});

function main() {
  map = L.map('map').setView([49.0, 31.0], 6);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
  }).addTo(map);

  document.getElementById('add').addEventListener('click', addCity);
}

function randomColor() {
  return (
    '#' +
    Math.floor(Math.random() * 16777215)
      .toString(16)
      .padStart(6, '0')
  );
}

function firstColor() {
  return '#b94d9e';
}

async function addCity() {
  const cityName = document.getElementById('city').value;

  const url =
    'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({
      // q: cityName + ', Ukraine',
      q: cityName,
      format: 'jsonv2',
      polygon_geojson: 1,
    });

  const response = await fetch(url);

  const results = await response.json();

  if (!results.length) {
    alert('Not found');
    return;
  }

  const geojson = results[0].geojson;

  let offsetGeoJSON = geojson;
  let color = firstColor();
  let style = { color, weight: 2, fillOpacity: 0.2, draggable: false };

  if (lastBounds) {
    const naturalLayer = L.geoJSON(geojson);
    const naturalBounds = naturalLayer.getBounds();
    const naturalWidth = naturalBounds.getEast() - naturalBounds.getWest();

    // Place new city so its left edge = right edge of last city + small gap
    const lngOffset =
      lastBounds.getEast() - naturalBounds.getWest() + naturalWidth * 0.1;
    const latOffset =
      lastBounds.getCenter().lat - naturalBounds.getCenter().lat;

    offsetGeoJSON = offsetCoordinates(geojson, lngOffset, latOffset);
    color = randomColor();
    style = { color, weight: 2, fillOpacity: 0.6, draggable: true };
  }

  const layers = geoJSONToLayers(offsetGeoJSON, style);
  const group = L.featureGroup(layers).addTo(map);

  // Enable dragging AFTER adding to map
  group.eachLayer(l => {
    enableRemoving(l, group, map);
    enableDragging(l, map);
    console.log(l);
    l.bindPopup(cityName);
  });


  lastBounds = group.getBounds();
  map.fitBounds(getAllBounds());
}

function coordsToLatLngs(coords, levelsDeep) {
  return L.GeoJSON.coordsToLatLngs(coords, levelsDeep);
}

// Convert GeoJSON geometry to individual Leaflet layers with draggable: true
function geoJSONToLayers(geojson, style) {
  const layers = [];

  function processGeometry(geometry) {
    const { type, coordinates } = geometry;
    if (type === 'Polygon') {
      layers.push(L.polygon(coordsToLatLngs(coordinates, 1), style));
    } else if (type === 'MultiPolygon') {
      coordinates.forEach(c => layers.push(L.polygon(coordsToLatLngs(c, 1), style)));
    } else if (type === 'LineString') {
      layers.push(L.polyline(coordsToLatLngs(coordinates, 0), style));
    } else if (type === 'MultiLineString') {
      coordinates.forEach(c => layers.push(L.polyline(coordsToLatLngs(c, 0), style)));
    }
  }

  if (geojson.type === 'GeometryCollection') {
    geojson.geometries.forEach(processGeometry);
  } else {
    processGeometry(geojson);
  }

  return layers;
}

// Shift all coordinates in a GeoJSON object by (lngOffset, latOffset)
function offsetCoordinates(geojson, lngOffset, latOffset) {
  return JSON.parse(JSON.stringify(geojson, (key, value) => {
    // GeoJSON coordinates are always [lng, lat] or nested arrays
    if (key === 'coordinates') {
      return shiftCoords(value, lngOffset, latOffset);
    }
    return value;
  }));
}

function shiftCoords(coords, lngOffset, latOffset) {
  if (typeof coords[0] === 'number') {
    // It's a single point [lng, lat]
    return [coords[0] + lngOffset, coords[1] + latOffset];
  }
  return coords.map(c => shiftCoords(c, lngOffset, latOffset));
}

// Get combined bounds of all layers on the map
function getAllBounds() {
  const allLayers = [];
  map.eachLayer(l => {
    if (l.getBounds) allLayers.push(l.getBounds());
  });
  if (!allLayers.length) return map.getBounds();
  return allLayers.reduce((acc, b) => acc.extend(b));
}

function enableDragging(layer, map) {
  layer.on('mousedown', function(e) {
    e.originalEvent.preventDefault();
    map.dragging.disable();

    const startLatLng = e.latlng;

    function onMouseMove(e) {
      const dx = e.latlng.lat - startLatLng.lat;
      const dy = e.latlng.lng - startLatLng.lng;

      // Shift all latlngs by the delta
      const newLatLngs = layer.getLatLngs().map(ring =>
        ring.map(ll => L.latLng(ll.lat + dx, ll.lng + dy))
      );
      layer.setLatLngs(newLatLngs);
      startLatLng.lat = e.latlng.lat;
      startLatLng.lng = e.latlng.lng;
    }

    function onMouseUp() {
      map.off('mousemove', onMouseMove);
      map.off('mouseup', onMouseUp);
      map.dragging.enable();
    }

    map.on('mousemove', onMouseMove);
    map.on('mouseup', onMouseUp);
  });

  // Change cursor on hover
  layer.on('mouseover', function() {
    layer._path.style.cursor = 'grab';
  });
  layer.on('mouseout', function() {
    layer._path.style.cursor = '';
  });
}

function enableRemoving(layer, group, map) {
  layer.on('dblclick', function(e) {
    L.DomEvent.stop(e); // prevent map zoom on dblclick
    map.removeLayer(group);
  });
}