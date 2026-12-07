const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
global.turf=require(path.join(root,'vendor/turf.min.js'));
require(path.join(root,'js/analysis.js'));require(path.join(root,'js/registry.js'));
const plateau=JSON.parse(fs.readFileSync(path.join(root,'data/plateau-buildings.geojson')));
const parcels=JSON.parse(fs.readFileSync(path.join(root,'data/cadastral-parcels.geojson')));
const osm=JSON.parse(fs.readFileSync(path.join(root,'data/musashi-kosugi.geojson')));
for(const[name,key,data]of [['plateau-buildings','URBAN_PLATEAU_DATA',plateau],['cadastral-parcels','URBAN_PARCEL_DATA',parcels]]){
  const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'data/'+name+'.js'),'utf8'),sandbox);assert.equal(JSON.stringify(sandbox.window[key]),JSON.stringify(data));
  UrbanAnalysis.validate(data);
}
assert.equal(plateau.features.length,12895);assert.equal(parcels.features.length,69);
assert.equal(plateau.features.filter(f=>f.properties.height!==null).length,11510);
assert.ok(plateau.features.every(f=>f.properties.height===null||f.properties.height>0&&f.properties.height<=203.5));
assert.ok(plateau.features.every(f=>f.properties['building:levels']===null||f.properties['building:levels']>0&&f.properties['building:levels']<=150));
assert.ok(parcels.features.every(f=>String(f.properties.coordinate_system).includes('公共座標')));
assert.ok(parcels.features.every(f=>!('owner'in f.properties)&&!('所有者'in f.properties)));
const actual=UrbanAnalysis.prepare({type:'FeatureCollection',features:[...osm.features.filter(f=>f.properties.kind!=='building'),...plateau.features]},turf.point(osm.metadata.origin));
for(const scenario of ['autonomous','drone','resilience']){
  const results=UrbanAnalysis.analyze(actual,scenario,800,osm.metadata.coverage_bbox);assert.ok(results.length>0);
  assert.ok(results.every(c=>c.checks.length>=3));assert.ok(results.every(c=>c.members.every(f=>f.properties.kind==='parking')));console.log(scenario,results.length);
}
const R=UrbanRegistry,p=parcels.features[0],props=p.properties,store=new R.Store();
const csv='地物ID,所有者,権利メモ\r\n'+props.id+',LOCAL_TEST_ONLY,"メモ,改行\n二行目"\r\n';
assert.deepEqual(store.load(csv,[p]),{total:1,matched:1,unmatched:0});assert.equal(store.get(p)['所有者'],'LOCAL_TEST_ONLY');assert.equal(store.get(p)['権利メモ'],'メモ,改行\n二行目');
assert.ok(!JSON.stringify(p).includes('LOCAL_TEST_ONLY'),'registry must never mutate public features');
const keyed='市区町村コード,大字名,丁目名,地番,地積_m2\n'+[props.municipality_code,props.town,props.chome,props.parcel_number,'321.5'].join(',');
assert.equal(store.load(keyed,[p]).matched,1);assert.equal(store.get(p)['地積_m2'],'321.5');
assert.throws(()=>R.parse('地番,所有者\n1,ANY'),/地物ID/);
assert.throws(()=>R.parse('地物ID,地積_m2\nx,-3'),/正の数値/);
assert.throws(()=>R.parse('地物ID,所有者\nx,"bad'),/閉じ/);
assert.throws(()=>R.parse('地物ID,所有者\nx,A\nx,B'),/重複/);
assert.throws(()=>R.parse('地物ID,__proto__\nx,A'),/未対応/);
const template=R.template([p]);assert.ok(!template.includes('LOCAL_TEST_ONLY'));assert.equal(store.load(template,[p]).matched,1);
store.clear();assert.equal(store.size,0);assert.equal(store.get(p),undefined);
console.log('Real layer geometry, missing-value codes, scenarios, strict registry joining and local-data separation passed.');
