/* Local-only registry records. No network, browser storage, or source mutation. */
(function(root){
  'use strict';
  const HEADERS=['地物ID','市区町村コード','大字名','丁目名','地番','地目','地積_m2','所有者','権利メモ','取得日'];
  const normalize=v=>String(v??'').normalize('NFKC').trim();
  const keyFor=p=>[p.municipality_code,p.town,p.chome,p.parcel_number].map(normalize).join('|');
  function parse(text){
    text=String(text).replace(/^\uFEFF/,'');
    const rows=[];let row=[],field='',quoted=false,afterQuote=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;afterQuote=true;}}else field+=c;continue;}
      if(c==='"'){if(field||afterQuote)throw new Error('CSVの引用符が不正です。');quoted=true;continue;}
      if(c===','){row.push(field);field='';afterQuote=false;continue;}
      if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field='';afterQuote=false;continue;}
      if(afterQuote)throw new Error('引用符の後は区切り文字か改行にしてください。');
      field+=c;
    }
    if(quoted)throw new Error('CSVの引用符が閉じられていません。');
    row.push(field);if(row.some(v=>v.trim()))rows.push(row);
    if(rows.length<2)throw new Error('見出し行と1件以上の登記レコードが必要です。');
    if(rows.length>5001)throw new Error('登記レコードは5,000件以下にしてください。');
    const headers=rows.shift().map(normalize);
    if(new Set(headers).size!==headers.length)throw new Error('CSVの見出しが重複しています。');
    if(headers.some(h=>!HEADERS.includes(h)))throw new Error('未対応の見出しがあります。照合用テンプレートを使ってください。');
    if(!headers.includes('地物ID')&&!['市区町村コード','大字名','丁目名','地番'].every(h=>headers.includes(h)))throw new Error('地物ID、または市区町村コード・大字名・丁目名・地番が必要です。');
    const seen=new Set();
    return rows.map((cells,index)=>{
      if(cells.length!==headers.length)throw new Error(`${index+2}行目の列数が見出しと一致しません。`);
      const record=Object.create(null);headers.forEach((h,i)=>{record[h]=normalize(cells[i]);});
      const id=record['地物ID'];
      if(!id&&(!record['市区町村コード']||!record['大字名']||!record['地番']))throw new Error(`${index+2}行目の照合キーが不足しています。地番だけでは照合しません。`);
      const key=id?'id:'+id:'parcel:'+['市区町村コード','大字名','丁目名','地番'].map(h=>record[h]||'').join('|');
      if(seen.has(key))throw new Error(`${index+2}行目の照合キーが重複しています。`);seen.add(key);
      const area=record['地積_m2'];if(area&&(!Number.isFinite(Number(area))||Number(area)<=0))throw new Error(`${index+2}行目の地積を正の数値で指定してください。`);
      return {key,values:record};
    });
  }
  class Store{
    #records=new Map();
    load(text,features){
      const records=parse(text);const ids=new Set(features.map(f=>f.properties.id));
      const parcelKeys=new Set(features.filter(f=>f.properties.kind==='parcel').map(f=>keyFor(f.properties)));
      const next=new Map();let matched=0;
      for(const r of records){next.set(r.key,r.values);if(r.key.startsWith('id:')?ids.has(r.key.slice(3)):parcelKeys.has(r.key.slice(7)))matched++;}
      this.#records=next;return {total:records.length,matched,unmatched:records.length-matched};
    }
    get(feature){const p=feature.properties;return this.#records.get('id:'+p.id)||(p.kind==='parcel'?this.#records.get('parcel:'+keyFor(p)):undefined);}
    clear(){this.#records.clear();}
    get size(){return this.#records.size;}
  }
  function csvCell(value){let s=String(value??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
  function template(parcels){
    const rows=parcels.map(f=>{const p=f.properties;return [p.id,p.municipality_code,p.town,p.chome,p.parcel_number,'','','','',''];});
    return '\uFEFF'+[HEADERS,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
  }
  root.UrbanRegistry={HEADERS,parse,Store,template};
})(typeof window==='undefined'?globalThis:window);
