/* Requires Playwright. Start a static server at port 3001, then:
   node tests/browser.cjs
   CHROMIUM_PATH=/usr/bin/chromium node tests/browser.cjs
*/
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
  const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const page=await b.newPage({viewport:{width:1440,height:1000}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:3001/');await page.waitForSelector('.candidate-card');await page.locator('#building-source').selectOption('osm');
  assert.ok((await page.locator('#dataset-status').innerText()).includes('10,574'));
  assert.equal(await page.locator('.candidate-card').count(),17);
  // Original OSM comparison mode still works; current screenshots live in public-layers tests.
  await page.locator('.candidate-card').first().click();
  assert.equal(await page.locator('#detail-tab').getAttribute('aria-selected'),'true');
  assert.ok((await page.locator('.detail-title').textContent()).includes('駐車場'));
  assert.ok((await page.locator('.source-link').first().getAttribute('href')).startsWith('https://www.openstreetmap.org/way/'));
  const before=await page.locator('.detail-eyebrow').innerText();await page.locator('[data-step="1"]').click();assert.notEqual(await page.locator('.detail-eyebrow').innerText(),before);
  await page.locator('#list-tab').click();
  // SVG candidate hit-testing should work with pointer capture.
  const hit=await page.evaluate(()=>{
    const svg=document.getElementById('map-svg');const p=svg.querySelector('[data-candidate]');
    const c=window.turf.centroid(window.turf.feature(window.URBAN_DEFAULT_DATA.features.find(f=>f.properties.id===p.dataset.candidate.split('+')[0]).geometry)).geometry.coordinates;
    const origin=window.URBAN_DEFAULT_DATA.metadata.origin;const x=(c[0]-origin[0])*111195*Math.cos(origin[1]*Math.PI/180),y=-(c[1]-origin[1])*111195;
    const point=new DOMPoint(x,y).matrixTransform(document.getElementById('world').getScreenCTM());return {x:point.x,y:point.y};
  });
  await page.mouse.click(hit.x,hit.y);assert.equal(await page.locator('#detail-tab').getAttribute('aria-selected'),'true');
  for(const scenario of ['micro','land']){
    await page.locator(`[data-scenario=${scenario}]`).click();assert.ok(await page.locator('.candidate-card').count()>0);
  }
  await page.locator('#radius').fill('400');await page.locator('#radius').dispatchEvent('input');assert.equal(await page.locator('#radius-value').textContent(),'400 m');
  await page.locator('#radius').fill('800');await page.locator('#radius').dispatchEvent('input');
  const downloadPromise=page.waitForEvent('download');await page.locator('#export-button').click();const download=await downloadPromise;
  const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(exported.type,'FeatureCollection');assert.equal(exported.metadata.license,'ODbL-1.0');assert.equal(exported.metadata.radius_m,800);assert.ok(exported.features.length>0);assert.ok(exported.features[0].properties.unverified.length>0);
  await page.locator('[data-scenario=policy]').click();assert.equal(await page.locator('#export-button').isDisabled(),true);assert.ok((await page.locator('#results').textContent()).includes('区域データ'));
  await page.locator('#about-button').click();assert.equal(await page.locator('#info-dialog').isVisible(),true);assert.ok((await page.locator('#source-details').textContent()).includes('2026-12-07'));await page.keyboard.press('Escape');
  await page.locator('#settings-button').click();await page.locator('#mapbox-token').fill('sk.invalid');await page.locator('#token-form button[type=submit]').click();assert.ok((await page.locator('#settings-message').textContent()).includes('pk.'));
  await page.locator('#geojson-file').setInputFiles({name:'invalid.geojson',mimeType:'application/json',buffer:Buffer.from('{"type":"FeatureCollection","features":[]}')});await page.waitForFunction(()=>document.getElementById('settings-message').textContent.includes('読込できません'));
  // Read a real source subset as imported data; no invented geographic features.
  const original=JSON.parse(fs.readFileSync(path.join(root,'data/musashi-kosugi.geojson'),'utf8'));
  const subset={...original,features:original.features.filter(f=>f.properties.kind==='parking').slice(0,4)};
  await page.locator('#geojson-file').setInputFiles({name:'real-subset.geojson',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(subset))});await page.waitForFunction(()=>document.querySelector('.map-heading h2').textContent.includes('読込エリア'));
  await page.locator('#settings-button').click();await page.locator('#restore-data').click();assert.ok((await page.locator('.map-heading h2').textContent()).includes('武蔵小杉'));await page.keyboard.press('Escape');
  await page.locator('[data-scenario=assembly]').click();
  const transform=await page.locator('#world').getAttribute('transform');await page.locator('#zoom-in').click();assert.notEqual(await page.locator('#world').getAttribute('transform'),transform);await page.locator('#reset-map').click();
  await page.locator('#layer-buildings').uncheck();assert.equal(await page.locator('[data-layer=building]').getAttribute('display'),'none');await page.locator('#layer-buildings').check();
  const mobile=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto('http://127.0.0.1:3001/');await mobile.waitForSelector('.candidate-card');
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Responsive screenshot is captured by public-layers tests.
  await mobile.locator('.candidate-card').first().click();assert.equal(await mobile.locator('#detail-tab').getAttribute('aria-selected'),'true');
  // Deny external requests: default functionality must use bundled assets only.
  const local=await b.newPage();await local.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:3001/')?route.continue():route.abort());await local.goto('http://127.0.0.1:3001/');await local.waitForSelector('.candidate-card');assert.equal(await local.locator('.candidate-card').count(),17);
  // Exercise the actual Mapbox renderer with local GeoJSON only. This verifies
  // rendering, not token validity or access to Mapbox's paid network services.
  local.on('pageerror',e=>errors.push(e.message));
  await local.addScriptTag({url:'http://127.0.0.1:3001/vendor/mapbox-gl.js'});
  await local.evaluate(()=>{const Original=mapboxgl.Map;mapboxgl.Map=class extends Original{constructor(options){super(options);window.testMap=this;}};});
  await local.locator('#settings-button').click();await local.locator('#mapbox-token').fill('pk.invalid');await local.locator('#token-form button[type=submit]').click();
  await local.waitForFunction(()=>document.body.classList.contains('mapbox-active'),null,{timeout:25000});
  assert.ok(await local.evaluate(()=>testMap.queryRenderedFeatures().length>100));
  assert.ok(await local.evaluate(()=>testMap.queryRenderedFeatures({layers:['candidate-fill']}).length>0));
  await local.locator('#toggle-3d').click();await local.waitForFunction(()=>testMap.getPitch()>49&&!testMap.isMoving());
  assert.equal(await local.locator('#toggle-3d').textContent(),'2D');
  // Mapbox rendering is asserted below; current PLATEAU screenshots are separate.
  await local.locator('#layer-buildings').uncheck();assert.equal(await local.evaluate(()=>testMap.getLayoutProperty('building-3d','visibility')),'none');
  await local.evaluate(()=>testMap.fire('error',{error:new Error('Simulated rendering failure')}));
  assert.equal(await local.locator('body').evaluate(e=>e.classList.contains('mapbox-active')),false);assert.equal(await local.locator('#toggle-3d').isEnabled(),true);
  // file:// navigation is blocked by this managed Chromium's administrator policy.
  await b.close();assert.deepEqual(errors,[]);console.log('Desktop, mobile, selection, filters, downloads, imports, external-network-independent rendering, Mapbox 3D and rendering-failure fallback passed.');
})().catch(e=>{console.error(e);process.exit(1);});
