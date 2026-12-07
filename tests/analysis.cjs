/* Development checks: node tests/analysis.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
global.turf = require(path.join(root,'vendor/turf.min.js'));
require(path.join(root,'js/analysis.js'));
const A=global.UrbanAnalysis;
const origin=turf.point([139.6607166,35.5766239]);
function rect(id,x,y,w,h,kind='parking',extra={}) {
  const point=(a,b)=>[origin.geometry.coordinates[0]+a/(111195*Math.cos(35.5766239*Math.PI/180)),origin.geometry.coordinates[1]+b/111195];
  return turf.polygon([[point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h),point(x,y)]],{id,kind,...extra});
}
const collection=features=>turf.featureCollection(features);
const prepare=features=>A.prepare(collection(features),origin);

// One close pair, one separated parcel, one known underground car park.
const f=prepare([rect('a',0,0,30,30),rect('b',45,0,30,30),rect('far',150,0,30,30),rect('underground',0,40,30,30,'parking',{parking:'underground'})]);
const pairs=A.analyze(f,'assembly',800);
assert.equal(pairs.length,1);assert.deepEqual(pairs[0].members.map(f=>f.properties.id),['a','b']);
assert.ok(Math.abs(pairs[0].area-1800)<5);
assert.equal(A.analyze(f,'land',800).length,3);
assert.equal(A.analyze(f,'land',25).length,1); // centroid, not polygon intersection
assert.equal(A.analyze(f,'policy',800).length,0);
assert.equal(A.analyze(prepare([rect('small',0,0,10,10)]),'land',800).length,0);

// Dense shapes do not become inferred housing or parcel candidates.
const dense=[];for(let x=0;x<6;x++)for(let y=0;y<6;y++)dense.push(rect(`b${x}-${y}`,x*14,y*14,7,7,'building'));
const micro=A.analyze(prepare(dense),'micro',800);
assert.equal(micro.length,1);assert.equal(micro[0].value,36);assert.ok(micro[0].reasons[0].includes('36'));
assert.equal(A.analyze(prepare(dense),'micro',800,[139.6607,35.5766,139.6609,35.5769]).length,0,'exclude incomplete catchments');

assert.throws(()=>A.validate({type:'FeatureCollection',features:[]}),/1〜/);
assert.throws(()=>A.validate(collection([rect('duplicate',0,0,30,30),rect('duplicate',50,0,30,30)])),/重複/);
const bad=rect('bad',0,0,20,20);bad.geometry.coordinates[0].pop();assert.throws(()=>A.validate(collection([bad])),/閉じ/);
assert.throws(()=>A.validate(collection([turf.point([181,0],{id:'p',kind:'station'})])),/座標/);

// The bundled browser wrapper must be exactly the source GeoJSON.
const data=JSON.parse(fs.readFileSync(path.join(root,'data/musashi-kosugi.geojson'),'utf8'));
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'data/default-data.js'),'utf8'),sandbox);
assert.equal(JSON.stringify(sandbox.window.URBAN_DEFAULT_DATA),JSON.stringify(data));
assert.equal(data.metadata.counts.building,10574);assert.equal(data.metadata.counts.parking,132);
const real=A.prepare(data,origin);
for(const scenario of ['assembly','micro','land']){
  const results=A.analyze(real,scenario,800,data.metadata.coverage_bbox);
  assert.ok(results.length>0);assert.ok(results.every(c=>c.distance<=800));
  assert.ok(results.every(c=>c.members.every(f=>/^way\//.test(f.properties.id))));
  console.log(`${scenario}: ${results.length} real-data screening candidates`);
}
console.log('Spatial calculations, missing-data rules, import validation and source consistency passed.');
