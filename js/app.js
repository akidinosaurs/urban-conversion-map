/* global UrbanAnalysis, UrbanMap, UrbanRegistry, turf */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {SCENARIOS,number}=UrbanAnalysis;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const registry=new UrbanRegistry.Store();
  const plateau=window.URBAN_PLATEAU_DATA,parcelData=window.URBAN_PARCEL_DATA||{features:[]};
  let buildingSource='plateau',imported=false;
  function defaultData(){
    const original=window.URBAN_DEFAULT_DATA;
    if(!plateau)buildingSource='osm';
    if(buildingSource==='osm')return original;
    return {type:'FeatureCollection',metadata:{...original.metadata,title:'武蔵小杉 / PLATEAU建物 + OpenStreetMap地物',source:'PLATEAU（川崎市）・OpenStreetMap contributors',license:'Mixed: CC-BY-4.0 (PLATEAU), ODbL-1.0 (OSM)',sources:[original.metadata,plateau.metadata]},features:[...original.features.filter(f=>f.properties.kind!=='building'),...plateau.features]};
  }
  let data=defaultData(),origin=data.metadata.origin;
  let features=[],parcels=[],candidates=[],selected=null,inspected=null,scenario='assembly',tab='list',radius=800,toastTimer,busy=false;
  let geoTarget='building',geoQuery='',geoFilter=null;
  const cache=new Map();
  const map=new UrbanMap({element:$('map-svg'),origin,onSelect:select,onInspect:inspect,onMessage:toast});
  function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),5500);}
  function returnToMap(){if(innerWidth<=800)window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  function info(){return SCENARIOS.find(s=>s.id===scenario);}
  function unit(){return scenario==='micro'?'件':'m²';}
  function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
  function layers(){return {buildings:$('layer-buildings').checked,parking:$('layer-parking').checked,radius:$('layer-radius').checked,parcels:$('layer-parcels').checked};}
  function renderScenarios(){$('scenarios').innerHTML=SCENARIOS.map(s=>`<button class="scenario-card" data-scenario="${s.id}" aria-pressed="${s.id===scenario}" style="--scenario:${s.color}"><span class="scenario-icon" aria-hidden="true">${s.icon}</span><span class="scenario-copy"><b>${s.title}</b><small>${s.subtitle}</small></span><span class="scenario-number">${s.number}</span></button>`).join('');}
  function analyze(){
    const key=`${scenario}:${radius}`;
    if(!cache.has(key))cache.set(key,UrbanAnalysis.analyze(features,scenario,radius,data.metadata?.coverage_bbox));
    candidates=cache.get(key);if(!candidates.some(c=>c.id===selected))selected=candidates[0]?.id||null;
    document.documentElement.style.setProperty('--scenario',info().color);
    $('summary-label').textContent=info().title;$('summary-count').textContent=scenario==='policy'?'—':number(candidates.length);
    $('summary-description').textContent=info().label;$('result-count').textContent=scenario==='policy'?'—':candidates.length;$('export-button').disabled=!candidates.length;
    map.setCandidates(candidates,selected,info().color);renderResults();
  }
  function empty(){
    if(scenario==='policy')return '<div class="empty-state"><div class="empty-icon">≋</div><h3>区域データの接続が必要です。</h3><p>用途地域・誘導区域・洪水浸水想定区域を年度と出典付きで接続するまでは、制度・防災による適性を判定しません。</p><p>PLATEAUの建物や登記所備付地図の筆があることだけでは、開発可能性を判断できません。</p><a href="docs/methodology.md" target="_blank" rel="noopener">分析方法を読む ↗</a></div>';
    return '<div class="empty-state"><h3>この条件では候補がありません。</h3><p>探索範囲やシナリオを変えてください。公開データの未登録や時点差があるため、実際の可能地が存在しないという意味ではありません。</p></div>';
  }
  function renderResults(){
    for(const [id,value]of [['list-tab','list'],['detail-tab','detail'],['geo-tab','geo']]){$(id).setAttribute('aria-selected',tab===value);$(id).setAttribute('tabindex',tab===value?'0':'-1');}
    $('results').setAttribute('aria-labelledby',tab==='geo'?'geo-tab':tab==='list'?'list-tab':'detail-tab');map.setInspectMode(tab==='geo',geoTarget);
    if(tab==='geo'){renderGeo();return;}
    if(!candidates.length){$('results').innerHTML=empty();return;}
    if(tab==='list'){
      const intros={assembly:'近接する駐車場を面積合計順に表示。筆界の隣接や統合可能性は未確認です。',micro:'100m²以下の建物形状の集積。需要やサービス不足を直接示すものではありません。',land:'500m²以上の登録駐車場。平坦性・インフラ容量は未確認です。',autonomous:'乗降・充電・受渡し拠点の調査仮説。道路中心線までの距離は接道や自律走行可能性を示しません。',drone:'面積と周辺建物高さを調べる出発点。飛行空域や離着陸の可否は判定していません。',resilience:'共同配送・蓄電/充電・防災拠点の調査仮説。自給能力や非常時の継続時間は未算定です。'};
      $('results').innerHTML=`<p class="result-intro">${intros[scenario]||''}</p>`+candidates.map((c,i)=>`<button class="candidate-card ${c.id===selected?'selected':''}" data-select="${esc(c.id)}"><div class="candidate-top"><span class="candidate-index">${String(i+1).padStart(2,'0')}</span><strong>${esc(c.title)}</strong><span>↗</span></div><div class="candidate-metric"><b>${number(c.value)}</b><small>${unit()}</small><span>駅から ${number(c.distance)}m</span></div><p class="candidate-label">${esc(c.metric)}</p></button>`).join('');return;
    }
    const c=candidates.find(c=>c.id===selected)||candidates[0],index=candidates.indexOf(c);
    const types=[...new Set(c.members.map(f=>f.properties.usage||(f.properties.parking==='surface'?'平面駐車場':f.properties.kind==='parking'?'駐車場（形式不明）':'建物（用途未確認）')))].join('・');
    $('results').innerHTML=`<div class="detail-eyebrow">INVESTIGATE / ${String(index+1).padStart(2,'0')}</div><h3 class="detail-title">${esc(c.title)}</h3><span class="evidence-badge">公開地物に基づく調査仮説</span><div class="detail-metric"><strong>${number(c.value)}<small>${unit()}</small></strong><span>${esc(c.metric)}</span></div><dl class="facts"><div><dt>駅からの直線距離</dt><dd>${number(c.distance)} m</dd></div><div><dt>登録用途</dt><dd>${esc(types)}</dd></div><div><dt>築年・取得可能性</dt><dd>未確認</dd></div><div><dt>事業性・許認可</dt><dd>未判定</dd></div></dl><div class="detail-section"><h3>この候補を表示した理由</h3><ul>${c.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div><div class="detail-section"><h3>追加資料・現地で確認すること</h3><ul>${c.checks.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></div><div class="detail-section"><button class="button" data-inspect-parcels>重なる公開筆データを確認</button><p class="microcopy">公開区域のみ。地図上の重なりは権利関係の確定ではありません。</p></div><div class="detail-section"><h3>出典</h3>${c.members.map(f=>sourceLink(f)).join('')}</div><div class="detail-step"><button data-step="-1" ${index===0?'disabled':''} aria-label="前の候補">←</button><span>${index+1} / ${candidates.length}</span><button data-step="1" ${index===candidates.length-1?'disabled':''} aria-label="次の候補">→</button></div>`;
  }
  function sourceLink(f){const url=f.properties.source_url;return typeof url==='string'&&/^https:\/\//i.test(url)?`<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(f.properties.id)} · 出典を確認 ↗</a>`:`<span class="source-link">${esc(f.properties.id)} · 出典URL未登録</span>`;}
  function select(id){if(!candidates.some(c=>c.id===id))return;selected=id;tab='detail';map.setCandidates(candidates,selected,info().color);map.setInspected(null);map.focus(candidates.find(c=>c.id===id));renderResults();$('results').scrollTop=0;}
  function inspect(f){if(!f)return;inspected=f;geoTarget=f.properties.kind==='parcel'?'parcel':'building';tab='geo';map.setInspected(f);renderResults();$('results').scrollTop=0;}
  function overlap(a,b){try{return turf.booleanIntersects(a,b);}catch{return false;}}
  function renderGeo(){
    const p=inspected?.properties;
    let body='';
    if(p){
      const isParcel=p.kind==='parcel',record=registry.get(inspected);
      const facts=isParcel?[
        ['地番',`${p.locality||''} ${p.parcel_number||'未登録'}`],['座標系',p.coordinate_system||'不明'],['図上形状の面積',`${number(turf.area(inspected))} m²`],['精度区分',p.accuracy||'不明'],['地図番号',p.map_number||'不明'],['配信データ',imported?'読込データ':'amx-a / 原図時点不明']
      ]:[['高さ',p.height!=null?`${p.height} m`:'属性なし'],['高さの根拠',p.height_source|| (p.height?'登録タグ':'不明')],['用途',p.usage||'未登録'],['地上階数',p['building:levels']??'未登録'],['モデル年度',p.source_year||'OSM登録'],['調査年度',p.survey_year||'未登録（築年ではありません）']];
      body=`<div class="detail-section"><span class="detail-eyebrow">${isParcel?'CADASTRAL MAP':'BUILDING / '+esc(p.source||'OSM')}</span><h3 class="detail-title">${isParcel?esc((p.locality||'')+' '+(p.parcel_number||'地番未登録')):esc(p.name||p.building_id||'選択した建物')}</h3><dl class="facts">${facts.map(([a,b])=>`<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl><p class="microcopy id-text">地物ID：${esc(p.id)}${isParcel?'（アプリ内ID・法務省の筆IDではありません）':''}</p>${sourceLink(inspected)}<p class="microcopy">${isParcel?'筆データは公開区域のみです。量子化・時点差があり、公簿地積・確定測量成果とは異なります。':'PLATEAUは2022年度LOD1の水平投影形状です。屋根形状・現況・登記上の建物と同一とは限りません。'}</p></div><div class="detail-section"><h3>手元の登記事項</h3>${record?`<span class="evidence-badge">手元CSV・公開データとは別情報</span><dl class="registry-facts">${['地目','地積_m2','所有者','権利メモ','取得日'].map(k=>`<div><dt>${esc(k==='地積_m2'?'公簿地積（m²）':k)}</dt><dd>${esc(record[k]||'未入力')}</dd></div>`).join('')}</dl>`:`<p class="microcopy">${registry.size?'この地物に照合できるレコードはありません。':'登記CSVは未読込です。所有者・権利は公開地図に含まれません。'}</p>`}<button class="text-button" data-open-registry>登記CSVの設定を開く ↗</button></div>`;
      if(!isParcel){const related=parcels.filter(f=>overlap(f,inspected));body+=`<div class="detail-section"><h3>形状が重なる公開筆：${related.length}件</h3><p class="microcopy">重なりは所在・権利関係の証明ではありません。区域外や未収録の場合もあります。</p>${related.slice(0,10).map(f=>`<button class="geo-row" data-inspect="${esc(f.properties.id)}">${esc(f.properties.locality)} ${esc(f.properties.parcel_number)} ↗</button>`).join('')}</div>`;}
    }
    $('results').innerHTML=`<p class="result-intro">建物の高さ・用途、公開筆の地番、手元の登記事項を確認します。地図をクリックするか検索してください。</p><label class="section-label" for="inspection-target">調べる地物</label><select id="inspection-target" class="source-select"><option value="building" ${geoTarget==='building'?'selected':''}>建物形状</option><option value="parcel" ${geoTarget==='parcel'?'selected':''}>登記所備付地図・筆（${parcels.length}件）</option></select><label class="sr-only" for="geo-search">建物ID・地番などで検索</label><input id="geo-search" class="geo-search" placeholder="${geoTarget==='parcel'?'町丁目・地番・地物ID':'名称・建物ID・用途'}" value="${esc(geoQuery)}">${body?`<div id="geo-detail">${body}</div>`:""}<div id="geo-search-results"></div>`;
    renderSearch();
  }
  function renderSearch(){
    const q=geoQuery.normalize('NFKC').toLowerCase().trim();
    const pool=geoTarget==='parcel'?parcels:features.filter(f=>f.properties.kind==='building');
    const matches=pool.filter(f=>(!geoFilter||geoTarget!=='parcel'||overlap(f,geoFilter))&&(!q||[f.properties.id,f.properties.name,f.properties.building_id,f.properties.usage,f.properties.locality,f.properties.parcel_number].filter(Boolean).join(' ').normalize('NFKC').toLowerCase().includes(q))).sort((a,b)=>(a.properties.distance_m||0)-(b.properties.distance_m||0));
    $('geo-search-results').innerHTML=`<p class="microcopy">${matches.length}件${matches.length>12?'・先頭12件を表示':''}${geoFilter?'・選択した候補と重なる筆のみ':''}</p>`+matches.slice(0,12).map(f=>`<button class="geo-row ${inspected?.properties.id===f.properties.id?'selected':''}" data-inspect="${esc(f.properties.id)}"><span>${esc(f.properties.kind==='parcel'?(f.properties.locality+' '+f.properties.parcel_number):(f.properties.name||f.properties.building_id||f.properties.id.slice(-18)))}</span><small>${f.properties.kind==='parcel'?esc(f.properties.accuracy||'精度不明'):f.properties.height!=null?esc(f.properties.height)+' m':'高さ不明'}</small></button>`).join('')+(geoFilter?'<button class="text-button" data-clear-geo-filter>すべての公開筆を見る</button>':'');
  }
  function setDataset(next,isImport=false){
    const nextOrigin=isImport?(next.metadata?.origin||turf.center(next).geometry.coordinates):next.metadata.origin;
    if(!Array.isArray(nextOrigin)||nextOrigin.length!==2||!nextOrigin.every(Number.isFinite)||Math.abs(nextOrigin[0])>180||Math.abs(nextOrigin[1])>85)throw new Error('metadata.origin を有効な経度・緯度で指定してください。');
    const prepared=UrbanAnalysis.prepare(next,turf.point(nextOrigin));
    const nextParcels=isImport?prepared.filter(f=>f.properties.kind==='parcel'):parcelData.features;
    data=next;origin=nextOrigin;features=prepared;parcels=nextParcels;imported=isImport;cache.clear();selected=null;inspected=null;tab='list';geoQuery='';geoFilter=null;
    if(isImport){registry.clear();$('registry-status').textContent='データ差し替えのため登記情報を消去しました。';}
    if(isImport&&parcels.length&&!features.some(f=>['building','parking'].includes(f.properties.kind)))$('layer-parcels').checked=true;
    $('building-source').disabled=isImport;$('building-source').value=buildingSource;
    $('building-source').querySelector('[value=plateau]').disabled=!plateau;
    map.setData(features,origin,data.metadata?.coverage_bbox);map.setParcels(parcels);map.setLayers(layers());analyze();
    const buildings=features.filter(f=>f.properties.kind==='building').length,parking=features.filter(f=>f.properties.kind==='parking').length;
    $('dataset-status').textContent=`${isImport?'読込データ':buildingSource==='plateau'?'PLATEAU 2022':'OSM'} · 建物 ${number(buildings)}件 / 駐車場 ${number(parking)}件 / 公開筆 ${parcels.length}件`;
    document.querySelector('.project-label').innerHTML=`<span class="status-dot"></span> ${isImport?'読込エリア':'武蔵小杉エリア'} <span class="tag">${isImport?'IMPORTED DATA':'PLATEAU + OSM'}</span>`;
    document.querySelector('.map-heading h2').innerHTML=isImport?'読込エリア <span>Imported GeoJSON</span>':'武蔵小杉 <span>Musashi-kosugi</span>';
    $('distance-note').textContent=isImport?'読込データの基点からの直線距離':'JR武蔵小杉駅を基点とする直線距離';
    const md=data.metadata||{};
    $('source-details').innerHTML=`<p>データ：${esc(md.title||'読込GeoJSON')}<br>提供：${esc(md.source||'未登録')}<br>取得：${esc(md.retrieved_at||'未登録')}<br>OSM元データ：${esc(md.osm_base_timestamp||'対象外')}<br>ライセンス：${esc(md.license||'未登録')}<br>距離の基点：${esc(md.origin_name||origin.join(', '))}</p>${isImport?'':`<p>建物：PLATEAU 川崎市2022年度LOD1を水平投影・座標丸めして作成。高さはbldg:measuredHeight属性。調査年は築年ではありません。<br>筆：法務省公開地図のamx-a（原図・登記基準日は不明）から公共座標の69件を抽出。座標量子化があり、原筆IDは配信元で省略されています。<br>各データの取得日時・原本URL・加工方法は同梱GeoJSONと <a href="docs/public-layers.md" target="_blank">出典台帳</a> に記録しています。</p>`}<p>取得日時は現地確認日ではありません。登記CSVは本人が用意した別資料で、このタブ内だけで照合します。</p>`;
  }
  $('scenarios').addEventListener('click',e=>{const b=e.target.closest('[data-scenario]');if(!b)return;scenario=b.dataset.scenario;tab='list';map.setInspected(null);renderScenarios();analyze();returnToMap();});
  for(const [id,value]of [['list-tab','list'],['detail-tab','detail'],['geo-tab','geo']]){
    $(id).addEventListener('click',()=>{tab=value;renderResults();});
    $(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const ids=['list-tab','detail-tab','geo-tab'];const next=ids[(ids.indexOf(id)+(e.key==='ArrowRight'?1:2))%3];$(next).click();$(next).focus();}});
  }
  $('results').addEventListener('click',e=>{
    let b=e.target.closest('[data-select]');if(b){select(b.dataset.select);return;}
    b=e.target.closest('[data-step]');if(b){const c=candidates[candidates.findIndex(c=>c.id===selected)+Number(b.dataset.step)];if(c)select(c.id);return;}
    b=e.target.closest('[data-inspect]');if(b){const f=[...features,...parcels].find(f=>f.properties.id===b.dataset.inspect);if(f){inspect(f);map.focus(f);}return;}
    if(e.target.closest('[data-open-registry]')){$('settings-dialog').showModal();return;}
    if(e.target.closest('[data-clear-geo-filter]')){geoFilter=null;renderSearch();return;}
    if(e.target.closest('[data-inspect-parcels]')){const c=candidates.find(c=>c.id===selected);geoFilter=turf.feature(c.geometry);geoTarget='parcel';inspected=null;geoQuery='';tab='geo';$('layer-parcels').checked=true;map.setLayers(layers());renderResults();}
  });
  $('results').addEventListener('input',e=>{if(e.target.id==='geo-search'){geoQuery=e.target.value;inspected=null;map.setInspected(null);$('geo-detail')?.remove();renderSearch();}});
  $('results').addEventListener('change',e=>{if(e.target.id==='inspection-target'){geoTarget=e.target.value;geoQuery='';geoFilter=null;inspected=null;map.setInspected(null);if(geoTarget==='parcel'){$('layer-parcels').checked=true;map.setLayers(layers());}renderResults();}});
  $('building-source').addEventListener('change',e=>{buildingSource=e.target.value;setDataset(defaultData());returnToMap();});
  $('radius').addEventListener('input',e=>{radius=Number(e.target.value);$('radius-value').textContent=`${radius} m`;map.setRadius(radius);analyze();});$('radius').addEventListener('change',returnToMap);
  for(const id of ['buildings','parking','radius','parcels'])$(`layer-${id}`).addEventListener('change',()=>map.setLayers(layers()));
  $('zoom-in').addEventListener('click',()=>map.zoom(1.35));$('zoom-out').addEventListener('click',()=>map.zoom(1/1.35));$('reset-map').addEventListener('click',()=>map.reset());
  $('toggle-3d').addEventListener('click',async()=>{if(busy)return;const b=$('toggle-3d');if(map.mb){map.toggle3d();return;}busy=true;b.disabled=true;try{await map.enableMapLibre();map.toggle3d();}catch(error){map.disableMapbox();toast(error.message);}finally{busy=false;b.disabled=false;}});
  $('mobile-controls').addEventListener('click',()=>$('analysis-controls').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  for(const id of ['about-button','source-button'])$(id).addEventListener('click',()=>$('info-dialog').showModal());
  for(const id of ['settings-button','header-settings'])$(id).addEventListener('click',()=>$('settings-dialog').showModal());
  document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  $('export-button').addEventListener('click',()=>{
    const license=imported?(data.metadata?.license||'Unspecified'):scenario==='micro'&&buildingSource==='plateau'?'CC-BY-4.0':scenario==='drone'&&buildingSource==='plateau'?'ODbL-1.0 (OSM), CC-BY-4.0 (PLATEAU attributes)':'ODbL-1.0';
    const metadata={scenario,scenario_title:info().title,radius_m:radius,origin,generated_at:new Date().toISOString(),source:data.metadata||{},license,evidence:'Screening clues, not a feasibility or legal determination',registry_records_included:false};
    const result={type:'FeatureCollection',metadata,features:candidates.map(c=>turf.feature(c.geometry,{id:c.id,title:c.title,metric:c.metric,value:c.value,unit:unit(),area_m2:c.area,distance_m:c.distance,source_ids:c.members.map(f=>f.properties.id),reasons:c.reasons,unverified:c.checks,scenario,evidence_status:'unverified_screening_clue'}))};
    download(`urban-conversion-${scenario}.geojson`,JSON.stringify(result,null,2),'application/geo+json');toast('公開情報の候補を保存しました。手元の登記事項は含めていません。');
  });
  $('geojson-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>20*1024*1024)throw new Error('20MB以下にしてください。');const next=JSON.parse(await file.text());UrbanAnalysis.validate(next);setDataset(next,true);$('settings-dialog').close();returnToMap();toast('GeoJSONを読み込みました。出典と基点を確認してください。');}catch(error){$('settings-message').textContent='読込できませんでした：'+error.message;}finally{e.target.value='';}});
  $('restore-data').addEventListener('click',()=>{registry.clear();$('registry-status').textContent='登記情報を消去しました。';setDataset(defaultData());$('settings-message').textContent='武蔵小杉の初期データに戻しました。';});
  $('registry-template').addEventListener('click',()=>download('registry-match-template.csv',UrbanRegistry.template(parcels),'text/csv;charset=utf-8'));
  $('registry-clear').addEventListener('click',()=>{registry.clear();$('registry-status').textContent='登記情報を消去しました。';if(tab==='geo')renderResults();});
  $('registry-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2*1024*1024)throw new Error('CSVは2MB以下にしてください。');const bytes=await file.arrayBuffer();let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('shift_jis',{fatal:true}).decode(bytes);}const result=registry.load(text,[...features,...parcels]);$('registry-status').textContent=`${result.total}件読込 / 照合${result.matched}件 / 未照合${result.unmatched}件。このタブ内のみ。`;if(tab==='geo')renderResults();toast('登記事項をタブ内に読み込みました。公開・送信はしていません。');}catch(error){$('registry-status').textContent='読込できませんでした：'+error.message;}finally{e.target.value='';}});
  $('token-form').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const token=$('mapbox-token').value.trim();if(!/^pk\.[A-Za-z0-9_.-]+$/.test(token)){$('settings-message').textContent='pk. から始まるMapbox公開トークンを入力してください。';return;}busy=true;const submit=e.target.querySelector('[type=submit]');submit.disabled=true;$('settings-message').textContent='Mapboxを起動しています…';try{await map.enableMapbox(token);try{localStorage.setItem('urban-shift-mapbox-token',token);}catch{}$('settings-dialog').close();$('settings-message').textContent='';toast('Mapbox表示に切り替えました。');}catch(error){$('settings-message').textContent=error.message;map.disableMapbox();}finally{busy=false;submit.disabled=false;}});
  $('clear-token').addEventListener('click',()=>{try{localStorage.removeItem('urban-shift-mapbox-token');}catch{}$('mapbox-token').value='';map.disableMapbox();$('settings-message').textContent='2Dに戻し、保存トークンを削除しました。';});
  try{const saved=localStorage.getItem('urban-shift-mapbox-token');if(saved)$('mapbox-token').value=saved;}catch{}
  try{renderScenarios();setDataset(data);}catch(error){$('results').innerHTML=`<div class="empty-state"><h3>データを読み込めませんでした。</h3><p>${esc(error.message)}</p></div>`;$('dataset-status').textContent='データエラー';console.error(error);}
})();
