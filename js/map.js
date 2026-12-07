/* global turf */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COLORS = { building:'#d4dace',parking:'#e4d7b9',road:'#ffffff',rail:'#a7b3a0',park:'#d5e1c5',water:'#bfd5d7' };
  const escape = (v) => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  class UrbanMap {
    constructor({element, origin, onSelect, onInspect, onMessage}) {
      this.svg = element; this.origin = origin; this.onSelect = onSelect; this.onMessage = onMessage;
      this.features = []; this.candidates = []; this.selected = null; this.color = '#b98841';
      this.onInspect=onInspect;this.parcels=[];this.featureIndex=new Map();this.inspectionTarget='building';this.inspectionMode=false;this.inspected=null;
      this.layers = { buildings:true, parking:true, radius:true,parcels:false }; this.radius = 800; this.camera = {x:0,y:0,scale:.5};
      this.svg.innerHTML = '<defs><pattern id="map-grid" width="50" height="50" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#dfe4d7"/></pattern></defs><rect width="100%" height="100%" fill="url(#map-grid)"/><g id="world"><g id="context"></g><g id="distance-ring"></g><g id="candidate-shapes"></g></g><g id="map-labels"></g>';
      this.world = this.svg.querySelector('#world');
      this.svg.querySelector('#candidate-shapes').insertAdjacentHTML('beforebegin','<g id="parcel-shapes"></g>');
      this.world.insertAdjacentHTML('beforeend','<g id="inspected-shape" pointer-events="none"></g>');
      this.resizeObserver = new ResizeObserver(() => {this.resize();}); this.resizeObserver.observe(this.svg.parentElement);
      this.bind(); this.reset();
    }
    project(c) { return [(c[0]-this.origin[0])*111195*Math.cos(this.origin[1]*Math.PI/180), -(c[1]-this.origin[1])*111195]; }
    screen(c) {const [x,y]=this.project(c);return [x*this.camera.scale+this.camera.x,y*this.camera.scale+this.camera.y];}
    path(geometry) {
      const line = coords => coords.map((c,i) => {const p=this.project(c);return `${i?'L':'M'}${p[0].toFixed(2)},${p[1].toFixed(2)}`;}).join('');
      if (geometry.type === 'Polygon') return geometry.coordinates.map(r=>line(r)+'Z').join('');
      if (geometry.type === 'MultiPolygon') return geometry.coordinates.flatMap(p=>p.map(r=>line(r)+'Z')).join('');
      if (geometry.type === 'LineString') return line(geometry.coordinates);
      if (geometry.type === 'MultiLineString') return geometry.coordinates.map(line).join('');
      return '';
    }
    resize() {
      const r=this.svg.getBoundingClientRect(); const changed = this.width !== r.width;
      this.width=r.width;this.height=r.height;this.svg.setAttribute('viewBox',`0 0 ${this.width} ${this.height}`);
      if(changed)this.reset();else this.updateCamera();
      if(this.mb)this.mb.resize();
    }
    reset() {
      const mobile=innerWidth<=800;
      this.camera = {x:(this.width||1000)*(mobile?.52:.39),y:(this.height||700)*(mobile?.30:.46),scale:mobile?.34:Math.min(.58,Math.max(.28,((this.width||1000)-310)/1800))};
      this.updateCamera();
      if(this.mb)this.mb.jumpTo({center:this.origin,zoom:14.7,pitch:this.is3d?50:0,bearing:0,padding:{right:mobile?0:280,bottom:mobile?230:70,top:30,left:0}});
    }
    zoom(factor) {
      if(this.mb){factor>1?this.mb.zoomIn():this.mb.zoomOut();return;}
      this.zoomAt(factor,this.width/2,this.height*.4);
    }
    zoomAt(factor,x,y) {
      const next = Math.min(3,Math.max(.15,this.camera.scale*factor));const ratio=next/this.camera.scale;
      this.camera.x=x-(x-this.camera.x)*ratio;this.camera.y=y-(y-this.camera.y)*ratio;this.camera.scale=next;this.updateCamera();
    }
    updateCamera() {
      if(!this.world)return;
      this.world.setAttribute('transform',`translate(${this.camera.x},${this.camera.y}) scale(${this.camera.scale})`);
      this.renderLabels();
      const scale=document.getElementById('scale-label');const m=this.camera.scale>1?50:200;
      scale.textContent=`${m} m`;scale.style.width=`${m*this.camera.scale}px`;
    }
    bind() {
      let drag=null;this.moved=false;this.pointers=new Map();
      this.svg.addEventListener('pointerdown',e=>{
        if(e.pointerType==='mouse' && e.button!==0)return;
        this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(this.pointers.size>1){drag=null;this.moved=true;return;}
        drag={x:e.clientX,y:e.clientY,cx:this.camera.x,cy:this.camera.y};this.moved=false;this.svg.setPointerCapture(e.pointerId);
      });
      this.svg.addEventListener('pointermove',e=>{
        if(!this.pointers.has(e.pointerId))return;
        const old=[...this.pointers.values()];this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(this.pointers.size===2){
          const points=[...this.pointers.values()];const d0=Math.hypot(old[0].x-old[1].x,old[0].y-old[1].y);const d1=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
          const r=this.svg.getBoundingClientRect();if(d0>0)this.zoomAt(d1/d0,(points[0].x+points[1].x)/2-r.left,(points[0].y+points[1].y)/2-r.top);return;
        }
        if(!drag)return;
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)this.moved=true;
        this.camera.x=drag.cx+e.clientX-drag.x;this.camera.y=drag.cy+e.clientY-drag.y;this.updateCamera();
      });
      const finish=e=>{
        if(!this.moved && drag){
          const hits=document.elementsFromPoint(e.clientX,e.clientY);
          const candidate=hits.find(n=>n.dataset?.candidate);
          const feature=hits.find(n=>n.dataset?.feature&&(!this.inspectionMode||this.featureIndex.get(n.dataset.feature)?.properties.kind===this.inspectionTarget));
          if(candidate&&!this.inspectionMode)this.onSelect(candidate.dataset.candidate);
          else if(feature)this.onInspect?.(this.featureIndex.get(feature.dataset.feature));
        }
        this.pointers.delete(e.pointerId);drag=null;
      };
      this.svg.addEventListener('pointerup',finish);this.svg.addEventListener('pointercancel',e=>{this.pointers.delete(e.pointerId);drag=null;});
      this.svg.addEventListener('wheel',e=>{e.preventDefault();const r=this.svg.getBoundingClientRect();this.zoomAt(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);},{passive:false});
      this.svg.addEventListener('keydown',e=>{const id=e.target.dataset.candidate;if(id && ['Enter',' '].includes(e.key)){e.preventDefault();this.onSelect(id);}});
    }
    setData(features, origin, bbox) {
      this.features=features;this.origin=origin;this.bbox=bbox;
      this.updateFeatureIndex();
      const output=[];
      for(const kind of ['park','water','building','parking','road','rail']) {
        const paths=this.features.filter(f=>f.properties.kind===kind).map(f=>{
          const line=['road','rail','water'].includes(kind);
          const width=kind==='road'?(['primary','secondary','tertiary'].includes(f.properties.highway)?6:2.5):kind==='rail'?2.5:kind==='water'?7:.35;
          return `<path ${kind==='building'?`data-feature="${escape(f.properties.id)}"`:''} d="${this.path(f.geometry)}" fill="${line?'none':COLORS[kind]}" stroke="${line?COLORS[kind]:kind==='parking'?'#cfbd98':'#c6cebd'}" stroke-width="${width}" vector-effect="non-scaling-stroke" ${kind==='rail'?'stroke-dasharray="6 3"':''}/>`;
        }).join('');output.push(`<g data-layer="${kind}">${paths}</g>`);
      }
      this.svg.querySelector('#context').innerHTML=output.join('');this.setRadius(this.radius);this.setLayers(this.layers);this.reset();
      if(this.mb?.getSource('context'))this.mb.getSource('context').setData(this.mbData());
      if(this.mb&&this.rendererName==='MapLibre')this.refreshStationMarkers();
      this.inspected=null;this.setInspected(null);
    }
    updateFeatureIndex(){this.featureIndex=new Map([...this.features,...this.parcels].map(f=>[f.properties.id,f]));}
    refreshStationMarkers(){
      for(const marker of this.stationMarkers||[])marker.remove();this.stationMarkers=[];
      if(!this.mb||this.rendererName!=='MapLibre')return;
      for(const f of this.features.filter(f=>f.properties.kind==='station')){const el=document.createElement('span');el.className='station-marker';el.textContent=f.properties.name;this.stationMarkers.push(new this.rendererLibrary.Marker({element:el}).setLngLat(f.geometry.coordinates).addTo(this.mb));}
    }
    setParcels(parcels){
      this.parcels=parcels;this.updateFeatureIndex();
      this.svg.querySelector('#parcel-shapes').innerHTML=parcels.map(f=>`<path data-feature="${escape(f.properties.id)}" d="${this.path(f.geometry)}" fill="#b66d54" fill-opacity=".07" stroke="#b66d54" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`).join('');
      if(this.mb?.getSource('parcels'))this.mb.getSource('parcels').setData(turf.featureCollection(parcels));
      this.setLayers(this.layers);
    }
    setInspectMode(enabled,target='building'){this.inspectionMode=enabled;this.inspectionTarget=target;}
    setInspected(feature){
      this.inspected=feature;
      this.svg.querySelector('#inspected-shape').innerHTML=feature?`<path d="${this.path(feature.geometry)}" fill="#527c9d" fill-opacity=".22" stroke="#315d7d" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`:'';
      if(this.mb?.getSource('inspected'))this.mb.getSource('inspected').setData(turf.featureCollection(feature?[feature]:[]));
    }
    setRadius(radius) {
      this.radius=radius;
      const rings=[400,800].filter(n=>n<=radius);
      this.svg.querySelector('#distance-ring').innerHTML=rings.map(n=>`<circle cx="0" cy="0" r="${n}" fill="none" stroke="#a5b393" stroke-opacity=".6" stroke-width="1" stroke-dasharray="4 6" vector-effect="non-scaling-stroke"/>`).join('');
      if(this.mb?.getSource('radius'))this.mb.getSource('radius').setData(turf.featureCollection(rings.map(n=>turf.circle(this.origin,n,{units:'meters',steps:80}))));
      this.renderLabels();
    }
    setLayers(layers) {
      this.layers={...layers};
      for(const [key,kind] of [['buildings','building'],['parking','parking']]) {
        this.svg.querySelector(`[data-layer="${kind}"]`)?.setAttribute('display',layers[key]?'':'none');
        if(this.mb?.getLayer(kind))this.mb.setLayoutProperty(kind,'visibility',layers[key]?'visible':'none');
      }
      this.svg.querySelector('#distance-ring').setAttribute('display',layers.radius?'':'none');
      if(this.mb?.getLayer('radius'))this.mb.setLayoutProperty('radius','visibility',layers.radius?'visible':'none');
      if(this.mb?.getLayer('building-3d'))this.mb.setLayoutProperty('building-3d','visibility',layers.buildings&&this.is3d?'visible':'none');
      this.svg.querySelector('#parcel-shapes').setAttribute('display',layers.parcels?'':'none');
      for(const id of ['parcel-fill','parcel-line'])if(this.mb?.getLayer(id))this.mb.setLayoutProperty(id,'visibility',layers.parcels?'visible':'none');
      this.renderLabels();
    }
    setCandidates(candidates,selected,color) {
      this.candidates=candidates;this.selected=selected;this.color=color;
      const sorted=[...candidates].sort((a,b)=>(a.id===selected)-(b.id===selected));
      this.svg.querySelector('#candidate-shapes').innerHTML=sorted.map(c=>`<path data-candidate="${escape(c.id)}" tabindex="0" role="button" aria-label="${escape(c.title)}" d="${this.path(c.geometry)}" fill="${c.id===selected?'#65794f':color}" fill-opacity="${c.geometry.type==='Polygon'&&c.members[0].properties.kind==='building'?'.20':'.72'}" stroke="${c.id===selected?'#34482b':color}" stroke-width="${c.id===selected?2.3:1.3}" vector-effect="non-scaling-stroke"/>`).join('');
      this.renderLabels();
      if(this.mb?.getSource('candidates')){
        this.mb.getSource('candidates')?.setData(turf.featureCollection(candidates.map(c=>turf.feature(c.geometry,{id:c.id,selected:c.id===selected,color}))));
      }
    }
    renderLabels() {
      if(!this.width)return;const labels=[];
      for(const f of this.features.filter(f=>f.properties.kind==='station')) {
        const [x,y]=this.screen(f.geometry.coordinates);
        const operator=String(f.properties.tags?.operator||'');
        const name=f.properties.name+(f.properties.name==='武蔵小杉'?(operator.includes('東日本')?'（JR）':'（東急）'):'');
        labels.push(`<g transform="translate(${x},${y})"><rect x="-5" y="-5" width="10" height="10" rx="2" fill="#69795d" stroke="white" stroke-width="2"/><text class="map-station-label" x="10" y="4" font-size="12">${escape(name)}</text></g>`);
      }
      if(this.layers.radius)for(const n of [400,800].filter(v=>v<=this.radius))labels.push(`<text x="${this.camera.x+7}" y="${this.camera.y-n*this.camera.scale-7}" font-size="9" fill="#8b997c" class="map-label">${n}m</text>`);
      const named=this.features.filter(f=>f.properties.kind==='park'&&f.properties.name&&f.properties.area_m2>1500);
      for(const f of named){const [x,y]=this.screen(f.properties.centroid);labels.push(`<text x="${x}" y="${y}" font-size="9" fill="#8d9e7f" class="map-label" text-anchor="middle">${escape(f.properties.name)}</text>`);}
      this.candidates.forEach((c,i)=>{
        const coord=turf.centroid(turf.feature(c.geometry)).geometry.coordinates;const [x,y]=this.screen(coord);
        labels.push(`<g transform="translate(${x},${y})" pointer-events="none"><circle r="10" fill="${c.id===this.selected?'#536745':this.color}" stroke="white" stroke-width="1.5"/><text text-anchor="middle" y="3.5" fill="white" font-size="9" font-weight="600">${i+1}</text></g>`);
      });
      if(this.layers.parcels&&this.camera.scale>=.7)for(const f of this.parcels){const[x,y]=this.screen(turf.centroid(f).geometry.coordinates);labels.push(`<text x="${x}" y="${y}" font-size="9" text-anchor="middle" fill="#a65d47" class="map-label">${escape(f.properties.parcel_number)}</text>`);}
      this.svg.querySelector('#map-labels').innerHTML=labels.join('');
    }
    focus(candidate) {
      const coord=turf.centroid(turf.feature(candidate.geometry)).geometry.coordinates;
      if(this.mb){this.mb.easeTo({center:coord,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:500});return;}
      const [x,y]=this.project(coord);const mobile=innerWidth<=800;
      this.camera.x=this.width*(mobile?.5:.38)-x*this.camera.scale;this.camera.y=this.height*(mobile?.28:.45)-y*this.camera.scale;this.updateCamera();
    }
    mbData() {
      return turf.featureCollection(this.features.map(f=>{
        const p=f.properties;let height=0;const raw=String(p.height||'');const levels=Number(p['building:levels']);
        if(/^\d+(\.\d+)?\s*(m)?$/.test(raw)&&parseFloat(raw)>0&&parseFloat(raw)<=500)height=parseFloat(raw);
        else if(Number.isFinite(levels)&&levels>0&&levels<=150)height=levels*3;
        return {...f,properties:{...p,display_height:Math.min(height,500)}};
      }));
    }
    async enableMapbox(token) {return this.enableRenderer('mapbox',token);}
    async enableMapLibre(){return this.enableRenderer('maplibre');}
    async enableRenderer(engine,token) {
      this.disableMapbox();
      const isMapbox=engine==='mapbox';const globalName=isMapbox?'mapboxgl':'maplibregl';
      if(!root[globalName])await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=isMapbox?'vendor/mapbox-gl.js':'vendor/maplibre-gl.js';script.onload=resolve;script.onerror=()=>reject(new Error('地図ライブラリを読み込めませんでした。'));document.head.append(script);});
      const library=root[globalName];if(library.supported&&!library.supported())throw new Error('WebGLが利用できません。2D地図を使ってください。');
      if(isMapbox)library.accessToken=token;this.rendererName=isMapbox?'Mapbox':'MapLibre';this.rendererLibrary=library;
      const style={version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#f0f2ea'}}]};if(isMapbox)style.glyphs='mapbox://fonts/mapbox/{fontstack}/{range}.pbf';
      const map=new library.Map({container:'mapbox',center:this.origin,zoom:14.8,dragRotate:false,touchPitch:false,attributionControl:true,style});
      map.touchZoomRotate.disableRotation();
      map.addControl(new library.ScaleControl({maxWidth:90,unit:'metric'}),'top-left');
      this.mb=map;let ready=false;
      map.on('error',()=>{if(this.mb!==map)return;this.disableMapbox();this.onMessage('Mapboxの通信または描画に失敗したため、同梱データの2D地図に戻しました。');});
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{if(!ready){if(this.mb===map)this.disableMapbox();reject(new Error('Mapboxの起動がタイムアウトしました。2D地図を継続します。'));}},15000);
        map.once('error',()=>{clearTimeout(timeout);reject(new Error('Mapboxの通信または描画に失敗しました。2D地図を継続します。'));});
        map.once('load',()=>{if(this.mb!==map){clearTimeout(timeout);reject(new Error('Mapboxを開始できませんでした。'));return;}
          map.addSource('context',{type:'geojson',data:this.mbData()});
          for(const kind of ['park','water','building','parking','road','rail']){
            const line=['water','road','rail'].includes(kind);
            map.addLayer({id:kind,type:line?'line':'fill',source:'context',filter:['==',['get','kind'],kind],paint:line?{'line-color':COLORS[kind],'line-width':kind==='road'?3:2}:{'fill-color':COLORS[kind],'fill-outline-color':kind==='parking'?'#cdbd98':'#c4ccbb'}});
          }
          map.addLayer({id:'building-3d',type:'fill-extrusion',source:'context',filter:['all',['==',['get','kind'],'building'],['>', ['get','display_height'],0]],layout:{visibility:'none'},paint:{'fill-extrusion-color':'#c2ccba','fill-extrusion-height':['get','display_height'],'fill-extrusion-opacity':.85}});
          map.addSource('parcels',{type:'geojson',data:turf.featureCollection(this.parcels)});
          map.addLayer({id:'parcel-fill',type:'fill',source:'parcels',paint:{'fill-color':'#b66d54','fill-opacity':.07}});
          map.addLayer({id:'parcel-line',type:'line',source:'parcels',paint:{'line-color':'#b66d54','line-width':1.5}});
          map.addSource('radius',{type:'geojson',data:turf.featureCollection([])});map.addLayer({id:'radius',type:'line',source:'radius',paint:{'line-color':'#9da98f','line-dasharray':[3,4],'line-width':1}});
          map.addSource('candidates',{type:'geojson',data:turf.featureCollection([])});
          map.addLayer({id:'candidate-fill',type:'fill',source:'candidates',paint:{'fill-color':['case',['get','selected'],'#65794f',['get','color']],'fill-opacity':.6}});
          map.addLayer({id:'candidate-outline',type:'line',source:'candidates',paint:{'line-color':['case',['get','selected'],'#34482b',['get','color']],'line-width':['case',['get','selected'],3,1.5]}});
          if(isMapbox)map.addLayer({id:'stations',type:'symbol',source:'context',filter:['==',['get','kind'],'station'],layout:{'text-field':['get','name'],'text-font':['DIN Pro Medium','Arial Unicode MS Regular'],'text-size':13,'text-allow-overlap':false},paint:{'text-color':'#536448','text-halo-color':'white','text-halo-width':2}});
          else this.refreshStationMarkers();
          map.addSource('inspected',{type:'geojson',data:turf.featureCollection([])});map.addLayer({id:'inspected',type:'line',source:'inspected',paint:{'line-color':'#315d7d','line-width':3}});
          map.on('click',e=>{
            const hits=map.queryRenderedFeatures(e.point,{layers:['candidate-fill','parcel-fill','building','building-3d']});
            const candidate=hits.find(f=>f.layer.id==='candidate-fill');
            if(candidate&&!this.inspectionMode){this.onSelect(candidate.properties.id);return;}
            const wanted=this.inspectionMode?this.inspectionTarget:undefined;
            const hit=hits.find(f=>f.layer.id!=='candidate-fill'&&(!wanted||(wanted==='parcel'?f.layer.id==='parcel-fill':['building','building-3d'].includes(f.layer.id))));
            if(hit)this.onInspect?.(this.featureIndex.get(hit.properties.id));
          });
          map.on('mouseenter','candidate-fill',()=>{map.getCanvas().style.cursor='pointer';});map.on('mouseleave','candidate-fill',()=>{map.getCanvas().style.cursor='';});
          this.setRadius(this.radius);this.setLayers(this.layers);this.setCandidates(this.candidates,this.selected,this.color);this.setInspected(this.inspected);this.reset();
          // Keep the SVG visible until workers have loaded all data and rendered.
          map.once('idle',()=>{if(this.mb!==map)return;clearTimeout(timeout);ready=true;
            document.body.classList.add('mapbox-active');document.getElementById('map-mode').textContent=this.rendererName+' · 2D';document.getElementById('toggle-3d').disabled=false;resolve();
          });
        });
      });
    }
    disableMapbox() {
      for(const marker of this.stationMarkers||[])marker.remove();this.stationMarkers=[];
      if(this.mb){const old=this.mb;this.mb=null;old.remove();}
      this.is3d=false;document.body.classList.remove('mapbox-active');document.getElementById('map-mode').textContent='2D · 公開地物';const button=document.getElementById('toggle-3d');button.disabled=false;button.textContent='3D';button.setAttribute('aria-label','3D表示に切り替える');
    }
    toggle3d() {
      if(!this.mb)return;this.is3d=!this.is3d;
      this.mb.setLayoutProperty('building-3d','visibility',this.is3d&&this.layers.buildings?'visible':'none');
      this.mb.easeTo({pitch:this.is3d?50:0,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:600});
      document.getElementById('toggle-3d').textContent=this.is3d?'2D':'3D';document.getElementById('toggle-3d').setAttribute('aria-label',this.is3d?'2D表示に切り替える':'3D表示に切り替える');document.getElementById('map-mode').textContent=this.rendererName+(this.is3d?' · 3D':' · 2D');
      if(this.is3d)this.onMessage('PLATEAU高さ属性を優先して立体表示。OSM等の階数のみの場合は1階3mの概算。屋根形状は再現しません。');
    }
  }
  root.UrbanMap=UrbanMap;
})(window);
