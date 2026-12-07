/* global turf */
(function (root) {
  'use strict';
  const SCENARIOS = [
    { id: 'assembly', number: '01', icon: '▧', title: '隣地統合の手がかり', subtitle: '近接する駐車場から探す', label: '駐車場どうしが20m以内', color: '#b98841' },
    { id: 'micro', number: '02', icon: '▦', title: '暮らしの隙間を探る', subtitle: '小さな建物の集積を見る', label: '150m圏の小規模建物形状', color: '#687b9a' },
    { id: 'land', number: '03', icon: '▱', title: '広さを活かす転換', subtitle: 'まとまった駐車場から探す', label: '500m²以上の登録駐車場', color: '#5a8068' },
    { id: 'policy', number: '04', icon: '≋', title: '制度・防災から考える', subtitle: '区域データの接続が必要', label: '公的な区域データが未接続', color: '#8b7195' },
    { id: 'autonomous', number: '05', icon: '⇄', title: '自動運転・配送ロボット', subtitle: '乗降・充電・受渡しの余白', label: '300m²以上・代表点50m圏に車道登録', color: '#477e8b' },
    { id: 'drone', number: '06', icon: '⌘', title: 'ドローンポート', subtitle: '面積と周囲の建物高さを見る', label: '500m²以上・飛行可否は未判定', color: '#7d71aa' },
    { id: 'resilience', number: '07', icon: '⌁', title: '地域の自律性', subtitle: '電力・物流・防災を支える拠点', label: '500m²以上・自立運営能力は未判定', color: '#7d8850' }
  ];
  const number = (n) => Math.round(n).toLocaleString('ja-JP');
  const center = (f) => f.properties?.centroid ? turf.point(f.properties.centroid) : turf.centroid(f);
  const distance = (a, b) => turf.distance(a, b, { units: 'meters' });
  function validate(data) {
    if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('FeatureCollection形式のGeoJSONが必要です。');
    if (!data.features.length || data.features.length > 30000) throw new Error('地物数は1〜30,000件にしてください。');
    const ids = new Set();
    for (const f of data.features) {
      if (f.type !== 'Feature' || !f.geometry || !['Polygon','MultiPolygon','LineString','MultiLineString','Point'].includes(f.geometry.type)) throw new Error('未対応のジオメトリが含まれています。');
      if (!f.properties || !['building','parking','road','rail','park','water','station','parcel'].includes(f.properties.kind)) throw new Error('properties.kind に地物の種類を指定してください。');
      if (typeof f.properties.id !== 'string' || !f.properties.id || ids.has(f.properties.id)) throw new Error('properties.id は重複しない文字列にしてください。');
      ids.add(f.properties.id);
      if (['building','parking','park','parcel'].includes(f.properties.kind) && !['Polygon','MultiPolygon'].includes(f.geometry.type)) throw new Error('建物・駐車場・公園・筆はPolygonかMultiPolygonにしてください。');
      let count = 0;
      turf.coordEach(f, (c) => { count++; if (c.length < 2 || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 85) throw new Error('座標はWGS84の経度・緯度で指定してください。'); });
      if (!count || count > 30000) throw new Error('ジオメトリの座標数が不正または過大です。');
      if (['Polygon','MultiPolygon'].includes(f.geometry.type)) {
        const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
        for (const polygon of polygons) for (const ring of polygon) {
          if (ring.length < 4 || ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) throw new Error('ポリゴンのリングを閉じてください。');
        }
        if (!Number.isFinite(turf.area(f)) || turf.area(f) <= 0) throw new Error('面積が0のポリゴンは使えません。');
      }
    }
    if (!data.features.some(f => ['building','parking','parcel'].includes(f.properties.kind))) throw new Error('建物・駐車場・筆の地物が必要です。');
    return data;
  }
  function prepare(data, origin) {
    validate(data);
    return data.features.map(f => {
      const c = center(f);
      return { ...f, properties: { ...f.properties, area_m2: ['Polygon','MultiPolygon'].includes(f.geometry.type) ? turf.area(f) : 0, distance_m: distance(origin, c), centroid: c.geometry.coordinates } };
    });
  }
  function analyze(features, scenario, radius, coverage) {
    const inRange = features.filter(f => f.properties.distance_m <= radius);
    const parking = inRange.filter(f => f.properties.kind === 'parking' && !['underground','multi-storey','rooftop'].includes(f.properties.parking));
    const make = (members, title, metric, value, reasons, checks, geometry) => {
      const p = members[0].properties;
      return { id: members.map(f => f.properties.id).sort().join('+'), title, metric, value, members, reasons, checks,
        area: members.reduce((n, f) => n + f.properties.area_m2, 0), distance: Math.min(...members.map(f => f.properties.distance_m)),
        geometry: geometry || (members.length === 1 ? members[0].geometry : { type: 'MultiPolygon', coordinates: members.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) }),
        name: p.name || title };
    };
    if (scenario === 'assembly') {
      const candidates = [];
      // Geometry proximity is only a screening clue, never cadastral adjacency.
      for (let i = 0; i < parking.length; i++) {
        const buffer = turf.buffer(parking[i], 20, { units: 'meters' });
        for (let j = i + 1; j < parking.length; j++) {
          if (turf.booleanIntersects(buffer, parking[j])) {
            const members = [parking[i], parking[j]];
            const area = members.reduce((s,f) => s + f.properties.area_m2, 0);
            candidates.push(make(members, '近接する2つの駐車場', '形状面積の合計', area,
              ['登録された駐車場の形状間隔が20m以内', '2地物の形状面積を合算（敷地面積ではありません）'],
              ['道路・水路を挟んでいないか', '筆界・所有者・取得意向', '接道・用途地域・指定容積率']));
          }
        }
      }
      return candidates.sort((a,b) => b.area-a.area);
    }
    if (scenario === 'micro') {
      const small = features.filter(f => f.properties.kind === 'building' && f.properties.area_m2 <= 100);
      // Bucket in local metres, then use geodesic Turf distance for the final test.
      const lat = small[0]?.properties.centroid[1] || 35.57;
      const cell = f => [Math.floor(f.properties.centroid[0]*111195*Math.cos(lat*Math.PI/180)/150),Math.floor(f.properties.centroid[1]*111195/150)];
      const index = new Map();
      for(const f of small){const key=cell(f).join(',');if(!index.has(key))index.set(key,[]);index.get(key).push(f);}
      const raw = inRange.filter(f => f.properties.kind === 'building' && f.properties.area_m2 <= 100).map(f => {
        const c = center(f);
        const [x,y]=cell(f);const nearby=[];
        for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)nearby.push(...(index.get(`${x+dx},${y+dy}`)||[]));
        const neighbors = nearby.filter(other => distance(c, center(other)) <= 150);
        return { f, neighbors, c };
      }).filter(v => v.neighbors.length >= 25).sort((a,b) => b.neighbors.length-a.neighbors.length);
      const chosen = [];
      for (const item of raw) {
        if(Array.isArray(coverage) && coverage.length===4){
          const bounds=turf.bbox(turf.circle(item.c,150,{units:'meters',steps:32}));
          if(bounds[0]<coverage[0]||bounds[1]<coverage[1]||bounds[2]>coverage[2]||bounds[3]>coverage[3])continue;
        }
        if (chosen.every(v => distance(v.c, item.c) >= 250)) chosen.push(item);
      }
      return chosen.map(({f, neighbors,c},i) => make([f], `小規模建物の集積 ${String(i+1).padStart(2,'0')}`, '150m圏の登録建物', neighbors.length,
        [`建築面積100m²以下の形状が150m圏に${neighbors.length}件`, '集積地点を250m以上離して表示（圏域は重複し得ます）'],
        ['住宅用途・世帯構成・居住実態', 'トランクルーム等の既存サービス', '利用者調査・出店可能な区画'], turf.circle(c, 150, { units: 'meters', steps: 48 }).geometry));
    }
    if (scenario === 'land') return parking.filter(f => f.properties.area_m2 >= 500).map(f => make([f], f.properties.name || 'まとまった駐車場', '登録形状の面積', f.properties.area_m2,
      ['登録形状の面積が500m²以上', f.properties.parking === 'surface' ? 'OSMに平面駐車場（surface）として登録' : '駐車形式は未登録。平面かどうかの確認が必要'],
      ['平坦性・接道幅・車両進入', '電力・上下水道・ハザード', '所有者意向・現利用・用途規制'])).sort((a,b) => b.area-a.area);
    if (scenario === 'autonomous') {
      const roads=features.filter(f=>f.properties.kind==='road'&&['primary','secondary','tertiary','unclassified','residential','service','living_street'].includes(f.properties.highway)&&f.geometry.type==='LineString');
      return parking.filter(f=>f.properties.area_m2>=300).flatMap(f=>{
        let nearest=Infinity;
        for(const road of roads){
          nearest=Math.min(nearest,turf.pointToLineDistance(center(f),road,{units:'meters'}));
        }
        if(nearest>50)return [];
        return [make([f],f.properties.name||'自動運転・受渡し拠点の調査候補','登録形状の面積',f.properties.area_m2,
          ['登録駐車場が300m²以上',`代表点から車道登録の中心線まで約${number(nearest)}m（接道判定ではありません）`],
          ['運行設計領域（ODD）・歩車分離・路面段差','乗降動線・通信・充電設備・遠隔監視','道路使用・公道走行の許認可・所有者意向'])];
      }).sort((a,b)=>b.area-a.area);
    }
    if(scenario==='drone'){
      const buildings=features.filter(f=>f.properties.kind==='building');
      return parking.filter(f=>f.properties.area_m2>=500).map(f=>{
        const nearby=buildings.filter(b=>distance(center(f),center(b))<=100);
        const heights=nearby.map(b=>Number(b.properties.height)).filter(h=>Number.isFinite(h)&&h>0);
        return make([f],f.properties.name||'ドローンポートの調査候補','登録形状の面積',f.properties.area_m2,
          ['登録駐車場が500m²以上（離着陸に必要な面積を保証しません）',`代表点100m圏の建物${nearby.length}件・高さ属性の最大${heights.length?number(Math.max(...heights))+'m':'不明'}（出典時点の登録値）`],
          ['DIPS等で空域・人口集中地区・許認可を確認','電線・樹木・風況・騒音・進入出経路を現地調査','運航方式・機体・安全距離・土地利用権原を確認']);
      }).sort((a,b)=>b.area-a.area);
    }
    if(scenario==='resilience')return parking.filter(f=>f.properties.area_m2>=500).map(f=>make([f],f.properties.name||'自律分散インフラの調査候補','登録形状の面積',f.properties.area_m2,
      ['登録駐車場が500m²以上','共同配送・蓄電/充電・防災備蓄の複合利用を検討する出発点'],
      ['系統接続・発電/蓄電容量・非常時の必要電力量','給水・通信・共同配送需要・避難所との連携','浸水・火災対策・運営主体・平常時と非常時の収支']))
      .sort((a,b)=>b.area-a.area);
    return [];
  }
  root.UrbanAnalysis = { SCENARIOS, number, validate, prepare, analyze };
})(typeof window === 'undefined' ? globalThis : window);
