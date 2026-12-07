/* global UrbanAnalysis, UrbanMap, turf */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {SCENARIOS,number} = UrbanAnalysis;
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let data=window.URBAN_DEFAULT_DATA;
  let origin=data.metadata.origin;
  let features=[];let candidates=[];let selected=null;let scenario='assembly';let tab='list';let radius=800;let toastTimer;let busy=false;
  const cache=new Map();
  const map=new UrbanMap({element:$('map-svg'),origin,onSelect:select,onMessage:toast});
  function toast(message) {clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),5500);}
  function scenarioInfo() {return SCENARIOS.find(s=>s.id===scenario);}
  function renderScenarios() {
    $('scenarios').innerHTML=SCENARIOS.map(s=>`<button class="scenario-card" data-scenario="${s.id}" aria-pressed="${s.id===scenario}" style="--scenario:${s.color}"><span class="scenario-icon" aria-hidden="true">${s.icon}</span><span class="scenario-copy"><b>${s.title}</b><small>${s.subtitle}</small></span><span class="scenario-number">${s.number}</span></button>`).join('');
  }
  function unit(){return scenario==='micro'?'件':'m²';}
  function analyze() {
    const key=`${scenario}:${radius}`;
    if(!cache.has(key))cache.set(key,UrbanAnalysis.analyze(features,scenario,radius,data.metadata?.coverage_bbox));
    candidates=cache.get(key);
    if(!candidates.some(c=>c.id===selected))selected=candidates[0]?.id||null;
    document.documentElement.style.setProperty('--scenario',scenarioInfo().color);
    $('summary-label').textContent=scenarioInfo().title;$('summary-count').textContent=scenario==='policy'?'—':number(candidates.length);
    $('summary-description').textContent=scenarioInfo().label;$('result-count').textContent=scenario==='policy'?'—':candidates.length;
    $('export-button').disabled=!candidates.length;
    map.setCandidates(candidates,selected,scenarioInfo().color);renderResults();
  }
  function emptyState() {
    if(scenario==='policy')return '<div class="empty-state"><div class="empty-icon">≋</div><h3>区域データを接続すると、<br>見えてくること。</h3><p>武蔵小杉の地物形状だけでは、制度・防災による用途転換を評価できません。</p><ul><li>川崎市の用途地域・都市計画</li><li>居住誘導区域などの計画区域</li><li>洪水浸水想定区域・浸水深</li></ul><p>公的データの範囲・基準日・利用条件を確認してから、区域との重なりを解析します。</p><a href="docs/methodology.md" target="_blank" rel="noopener">データ接続の方針を読む ↗</a></div>';
    return '<div class="empty-state"><div class="empty-icon">⌖</div><h3>この条件では候補がありません。</h3><p>探索範囲を広げるか、ほかのシナリオを選んでください。</p><p>候補がないことは、実際の可能地が存在しないことを意味しません。OSMの未登録・古い情報が影響する場合があります。</p></div>';
  }
  function renderResults() {
    $('list-tab').setAttribute('aria-selected',tab==='list');$('detail-tab').setAttribute('aria-selected',tab==='detail');
    $('results').setAttribute('aria-labelledby',tab==='list'?'list-tab':'detail-tab');
    $('list-tab').setAttribute('tabindex',tab==='list'?'0':'-1');$('detail-tab').setAttribute('tabindex',tab==='detail'?'0':'-1');
    if(!candidates.length){$('results').innerHTML=emptyState();return;}
    if(tab==='list'){
      const intro=scenario==='assembly'?'近接する駐車場を面積合計順に表示。筆界の隣接や統合可能性は未確認です。':scenario==='micro'?'建築面積100m²以下の形状の集積。住宅用途・需要の存在は未確認です。':'500m²以上の駐車場を形状面積順に表示。駅距離による適性の加点はしません。';
      $('results').innerHTML=`<p class="result-intro">${intro}</p>`+candidates.map((c,i)=>`<button class="candidate-card ${c.id===selected?'selected':''}" data-select="${esc(c.id)}"><div class="candidate-top"><span class="candidate-index">${String(i+1).padStart(2,'0')}</span><strong>${esc(c.title)}</strong><span>↗</span></div><div class="candidate-metric"><b>${number(c.value)}</b><small>${unit()}</small><span>駅から ${number(c.distance)}m</span></div><p class="candidate-label">${esc(c.metric)}</p></button>`).join('');return;
    }
    const c=candidates.find(c=>c.id===selected)||candidates[0];const index=candidates.indexOf(c);
    const types=[...new Set(c.members.map(f=>f.properties.parking==='surface'?'平面駐車場':f.properties.kind==='parking'?'駐車場（形式不明）':'建物（用途未確認）'))].join('・');
    const followups=c.checks.map(t=>`<li>${esc(t)}</li>`).join('');
    $('results').innerHTML=`<div class="detail-eyebrow">INVESTIGATE / ${String(index+1).padStart(2,'0')}</div><h3 class="detail-title">${esc(c.title)}</h3><span class="evidence-badge">公開地物に基づく参考抽出</span><div class="detail-metric"><strong>${number(c.value)}<small>${unit()}</small></strong><span>${esc(c.metric)}${scenario==='micro'?' / 需要・世帯数ではありません':''}</span></div><dl class="facts"><div><dt>駅からの直線距離</dt><dd>${number(c.distance)} m${c.members.length>1?'（最寄り形状）':''}</dd></div><div><dt>登録用途</dt><dd>${esc(types)}</dd></div><div><dt>築年・所有関係</dt><dd>不明</dd></div><div><dt>事業性・法的適合性</dt><dd>未判定</dd></div></dl><div class="detail-section"><h3>○ この候補を表示した理由</h3><ul>${c.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div><div class="detail-section"><h3>現地調査・追加資料で確認すること</h3><ul>${followups}</ul></div><div class="detail-section"><h3>地物の出典</h3>${c.members.map(f=>{
      const id=f.properties.id;const url=f.properties.source_url;const safe=typeof url==='string'&&/^https:\/\//i.test(url);
      return safe?`<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(id)} · OpenStreetMap等で確認 ↗</a>`:`<span class="source-link">${esc(id)} · 出典URL未登録</span>`;
    }).join('')}</div><div class="detail-step"><button data-step="-1" ${index===0?'disabled':''} aria-label="前の候補">←</button><span>${index+1} / ${candidates.length}</span><button data-step="1" ${index===candidates.length-1?'disabled':''} aria-label="次の候補">→</button></div>`;
  }
  function select(id){if(!candidates.some(c=>c.id===id))return;selected=id;tab='detail';map.setCandidates(candidates,selected,scenarioInfo().color);map.focus(candidates.find(c=>c.id===id));renderResults();$('results').scrollTop=0;}
  function setDataset(next,isImport=false){
    const newOrigin=isImport?(next.metadata?.origin||turf.center(next).geometry.coordinates):next.metadata.origin;
    if(!Array.isArray(newOrigin)||newOrigin.length!==2||!newOrigin.every(Number.isFinite)||Math.abs(newOrigin[0])>180||Math.abs(newOrigin[1])>85)throw new Error('metadata.origin は有効な経度・緯度にしてください。');
    const prepared=UrbanAnalysis.prepare(next,turf.point(newOrigin));
    data=next;origin=newOrigin;features=prepared;cache.clear();selected=null;tab='list';
    map.setData(features,origin,next.metadata?.coverage_bbox);analyze();
    const counts={};features.forEach(f=>{counts[f.properties.kind]=(counts[f.properties.kind]||0)+1;});
    $('dataset-status').textContent=`${isImport?'読込データ':'OSM'} · 建物 ${number(counts.building||0)}件 / 駐車場 ${number(counts.parking||0)}件`;
    document.querySelector('.project-label').innerHTML=`<span class="status-dot"></span> ${isImport?'読込エリア':'武蔵小杉エリア'} <span class="tag">${isImport?'IMPORTED DATA':'PUBLIC DATA'}</span>`;
    const h2=document.querySelector('.map-heading h2');h2.innerHTML=isImport?'読込エリア <span>Imported GeoJSON</span>':'武蔵小杉 <span>Musashi-kosugi</span>';
    $('distance-note').textContent=isImport?'読込データの基点からの直線距離':'JR武蔵小杉駅を基点とする直線距離';
    const md=next.metadata||{};
    $('source-details').innerHTML=`<p>データ名：${esc(md.title||'読込GeoJSON')}<br>提供：${esc(md.source||'未登録')}<br>取得日時：${esc(md.retrieved_at||'未登録')}<br>OSM元データ時点：${esc(md.osm_base_timestamp||'未登録')}<br>ライセンス：${esc(md.license||'未登録')}<br>距離の基点：${esc(md.origin_name||newOrigin.join(', '))}</p><p>OSM登録状況には地域差があり、現況とのずれや未登録があります。取得日が地物の現地確認日を意味するわけではありません。建物の面積は延床面積ではなく平面形状の面積です。</p>`;
    $('map-svg').setAttribute('aria-label',isImport?'読込GeoJSONの地図':'公開地物に基づく武蔵小杉周辺の地図');
  }
  function returnToMap(){if(innerWidth<=800)window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  $('mobile-controls').addEventListener('click',()=>$('analysis-controls').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  $('scenarios').addEventListener('click',e=>{const button=e.target.closest('[data-scenario]');if(!button)return;scenario=button.dataset.scenario;tab='list';renderScenarios();analyze();returnToMap();});
  $('results').addEventListener('click',e=>{
    const choose=e.target.closest('[data-select]');if(choose){select(choose.dataset.select);return;}
    const step=e.target.closest('[data-step]');if(step){const i=candidates.findIndex(c=>c.id===selected);const next=candidates[i+Number(step.dataset.step)];if(next)select(next.id);}
  });
  $('list-tab').addEventListener('click',()=>{tab='list';renderResults();});$('detail-tab').addEventListener('click',()=>{tab='detail';renderResults();});
  for(const id of ['list-tab','detail-tab'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const next=id==='list-tab'?'detail-tab':'list-tab';$(next).click();$(next).focus();}});
  $('radius').addEventListener('input',e=>{radius=Number(e.target.value);$('radius-value').textContent=`${radius} m`;map.setRadius(radius);analyze();});
  $('radius').addEventListener('change',returnToMap);
  for(const id of ['buildings','parking','radius'])$(`layer-${id}`).addEventListener('change',()=>map.setLayers({buildings:$('layer-buildings').checked,parking:$('layer-parking').checked,radius:$('layer-radius').checked}));
  $('zoom-in').addEventListener('click',()=>map.zoom(1.35));$('zoom-out').addEventListener('click',()=>map.zoom(1/1.35));$('reset-map').addEventListener('click',()=>map.reset());$('toggle-3d').addEventListener('click',()=>map.toggle3d());
  for(const id of ['about-button','source-button'])$(id).addEventListener('click',()=>$('info-dialog').showModal());
  $('settings-button').addEventListener('click',()=>$('settings-dialog').showModal());
  document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  $('export-button').addEventListener('click',()=>{
    const metadata={scenario,scenario_title:scenarioInfo().title,radius_m:radius,origin,generated_at:new Date().toISOString(),source:data.metadata||{},evidence:'Screening clues only; no property, legal or commercial feasibility determination',license:data.metadata?.license||'Unspecified; check original source terms'};
    const output={type:'FeatureCollection',metadata,features:candidates.map(c=>turf.feature(c.geometry,{id:c.id,title:c.title,metric:c.metric,value:c.value,unit:unit(),area_m2:c.area,distance_m:c.distance,source_ids:c.members.map(f=>f.properties.id),reasons:c.reasons,unverified:c.checks,scenario,evidence_status:'unverified_screening_clue'}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/geo+json'}));const a=document.createElement('a');a.href=url;a.download=`urban-shift-${scenario}.geojson`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('出典・抽出条件付きGeoJSONを保存しました。');
  });
  $('geojson-file').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    try{if(file.size>20*1024*1024)throw new Error('20MB以下のファイルを選んでください。');const next=JSON.parse(await file.text());UrbanAnalysis.validate(next);setDataset(next,true);$('settings-dialog').close();returnToMap();toast('GeoJSONを読み込みました。基点・出典情報も確認してください。');}
    catch(error){$('settings-message').textContent=`読込できませんでした：${error.message}`;}
    finally{e.target.value='';}
  });
  $('restore-data').addEventListener('click',()=>{setDataset(window.URBAN_DEFAULT_DATA);$('settings-message').textContent='武蔵小杉の初期データに戻しました。';});
  $('token-form').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;const token=$('mapbox-token').value.trim();
    if(!/^pk\.[A-Za-z0-9_.-]+$/.test(token)){$('settings-message').textContent='pk. から始まるMapbox公開トークンを入力してください。';return;}
    busy=true;const submit=e.target.querySelector('[type=submit]');submit.disabled=true;$('settings-message').textContent='Mapboxを起動しています…';
    try{await map.enableMapbox(token);try{localStorage.setItem('urban-shift-mapbox-token',token);}catch{}$('settings-dialog').close();$('settings-message').textContent='';toast('Mapbox表示に切り替えました。3Dは高さ・階数タグのある建物のみです。');}
    catch(error){$('settings-message').textContent=error.message;map.disableMapbox();}
    finally{busy=false;submit.disabled=false;}
  });
  $('clear-token').addEventListener('click',()=>{try{localStorage.removeItem('urban-shift-mapbox-token');}catch{}$('mapbox-token').value='';map.disableMapbox();$('settings-message').textContent='2D地図に戻しました。保存トークンを削除しました。';});
  try{const saved=localStorage.getItem('urban-shift-mapbox-token');if(saved)$('mapbox-token').value=saved;}catch{}
  // Do not initiate paid network services automatically just because a token is stored.
  try{renderScenarios();setDataset(data);}catch(error){$('results').innerHTML=`<div class="empty-state"><h3>データを読み込めませんでした。</h3><p>${esc(error.message)}</p></div>`;$('dataset-status').textContent='データエラー';console.error(error);}
})();
