// Read the ZIP central directory only for local Office Open XML workbooks.
// No links, macro execution, cached formula values or remote resources.
async function worksheetArchive(bytes){
  const v=new DataView(bytes),u32=i=>v.getUint32(i,true),u16=i=>v.getUint16(i,true);
  const names=new Map(),utf=new TextDecoder('utf-8',{fatal:true});
  const bad=()=>{throw Error('无法核验 XLSX 压缩结构，请另存为未加密的 .xlsx 或两列文本。');};
  let end=v.byteLength-22;
  while(end>=Math.max(0,v.byteLength-65557)&&u32(end)!==0x06054b50)end--;
  if(end<0||u32(end)!==0x06054b50||u16(end+4)||u16(end+6)||u16(end+10)>4000)bad();
  let cursor=u32(end+16),budget=48*1024*1024;
  for(let i=0;i<u16(end+10);i++){
    if(u32(cursor)!==0x02014b50)bad();
    const len=u16(cursor+28),key=utf.decode(new Uint8Array(bytes,cursor+46,len));
    if(names.has(key))bad();
    names.set(key,cursor);
    cursor+=46+len+u16(cursor+30)+u16(cursor+32);
  }
  return async path=>{
    const p=names.get(path);if(p==null)return null;
    const len=u32(p+24),z=u32(p+20),method=u16(p+10),loc=u32(p+42);
    if(u32(loc)!==0x04034b50||u16(p+8)&1||![0,8].includes(method)||len>16000000||(budget-=len)<0)bad();
    const input=new Uint8Array(bytes,loc+30+u16(loc+26)+u16(loc+28),z);
    let raw=input;
    if(method===8){
      let stream;
      try{stream=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}
      catch{throw Error('当前浏览器不支持 XLSX 本地解压，请使用新版浏览器或导出文本。');}
      raw=new Uint8Array(len);let pos=0;
      for(;;){
        const {done,value}=await stream.read();if(done)break;
        if(pos+value.length>len){await stream.cancel();bad();}
        raw.set(value,pos);pos+=value.length;
      }
      if(pos!==len)bad();
    }
    if(raw.length!==len)bad();
    let crc=-1;
    for(const b of raw){crc^=b;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
    if((~crc>>>0)!==u32(p+16))bad();
    const xml=utf.decode(raw);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))bad();
    const doc=new window.DOMParser().parseFromString(xml,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad();
    return doc;
  };
}
// Only convert complete decimal tokens in the two selected columns.
// Never coerce blanks, IDs with units, booleans, formula caches or thousands.
function spectralCell(v){
  if(typeof v!=='string')return v;
  const s=v.trim().replace(/^−/,'-');
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(s)&&Number.isFinite(+s)?+s:v;
}
async function parseWorkbook(item,opts){
  if(item.size>32000000)throw Error('工作簿超过 32 MB，请分谱区导出。');
  const get=await worksheetArchive(await item.arrayBuffer());
  const all=(node,name)=>node?Array.from(node.getElementsByTagName(name)):[];
  const book=await get('xl/workbook.xml'),links=await get('xl/_rels/workbook.xml.rels');
  const rel=new Map(all(links,'Relationship').filter(l=>!l.hasAttribute('TargetMode')&&/\/worksheet$/.test(l.getAttribute('Type'))).map(l=>[l.getAttribute('Id'),l.getAttribute('Target')]));
  const stringOf=node=>all(node,'t').map(c=>c.textContent).join('');
  const shared=all(await get('xl/sharedStrings.xml'),'si').map(stringOf);
  function value(c){
    if(all(c,'f').length)return null;
    const type=c.getAttribute('t'),v=all(c,'v')[0]?.textContent;
    if(type==='inlineStr')return stringOf(c);
    if(type==='s')return shared[+v];
    if(type==='str')return v;
    if(!type||type==='n')return v?.trim()&&Number.isFinite(+v)?+v:null;
    return null;
  }
  const out=[],skipped=[],want=opts.sheet?.trim().toLowerCase();
  for(const sh of all(book,'sheet')){
    const name=sh.getAttribute('name')||'';
    if(want&&name.toLowerCase()!==want)continue;
    if(sh.getAttribute('state')&&sh.getAttribute('state')!=='visible'){skipped.push(name);continue;}
    let path=rel.get(sh.getAttribute('r:id'));
    if(!path){skipped.push(name);continue;}
    path=path.startsWith('/')?path.slice(1):'xl/'+path;
    if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(path))throw Error('工作表路径不支持。');
    const doc=await get(path),fields={},rows=[];
    let first=false,head=[],miss=0,formulas=0,textRows=0;
    for(const row of all(doc,'row')){
      const obj={};
      for(const c of all(row,'c')){
        const col=(c.getAttribute('r')||'').replace(/[0-9]+$/,'').toUpperCase();
        const i=[...col].reduce((n,z)=>26*n+z.charCodeAt(0)-64,0);
        if((i===opts.xcol||i===opts.ycol)&&all(c,'f').length)formulas++;
        if(i===opts.xcol||i===opts.ycol||i===50||i===51)obj[i]=value(c);
      }
      if(typeof obj[50]==='string'&&['Source Energy','Pass Energy','Dwell Time','Periods','Number of Points','Species & Transition','Technique'].includes(obj[50]))fields[obj[50]]=obj[51];
      const tx=obj[opts.xcol],ty=obj[opts.ycol],x=spectralCell(tx),y=spectralCell(ty);
      const textPair=typeof tx==='string'||typeof ty==='string';
      if(Number.isFinite(x)&&Number.isFinite(y)){rows.push([x,y]);first=true;if(textPair)textRows++;}
      else if(!first&&typeof x==='string'&&typeof y==='string')head=[x.trim(),y.trim()];
      else if(first&&(x!=null||y!=null)||head.length&&(Number.isFinite(x)||Number.isFinite(y)))miss++;
    }
    if(rows.length<8){skipped.push(name);continue;}
    if(fields.Technique&&fields.Technique!=='XPS'){skipped.push(name);continue;}
    if(!head.length&&!want&&!/survey|[a-z]{1,2}\s*\d[spdf]/i.test(name)){skipped.push(name);continue;}
    const [hx='',hy='']=head;
    if(/background|transmission|residual|calculated fit|fitted|envelope|baseline|背景|拟合|残差|传输/i.test(hy))throw Error(name+' 的强度列为 '+hy+'，请改选实测强度列。');
    if(!want&&hx&&!/^(BE|KE|B\.?E\.?|K\.?E\.?|eV|Energy|Binding|Kinetic|结合能|动能|能量)/i.test(hx)){skipped.push(name);continue;}
    if(/^(KE|K\.?E\.?|Kinetic|动能)/i.test(hx)&&opts.axis!=='ke')throw Error(name+' 的表头为动能，请先选择 KE 转换。');
    if(/^(BE|B\.?E\.?|Binding|结合能)/i.test(hx)&&opts.axis==='ke')throw Error(name+' 已标为结合能，不再换算动能。');
    const inc=Math.sign(rows[1][0]-rows[0][0]);
    if(!inc||rows.some((r,i)=>i&&inc*(r[0]-rows[i-1][0])<=0))throw Error(name+' 的能量轴有重复或反向点，请检查列号及重复扫描。');
    const pos=key=>+fields[key]>0&&Number.isFinite(+fields[key])?+fields[key]:null;
    const count=pos('Number of Points');
    if(miss||formulas||count&&count!==rows.length)throw Error(name+' 的能量、强度列不完整或与记录点数不符。请检查公式与空白行。');
    const data=parseXY(rows.map(pair=>pair.join(',')).join('\n'),{...opts,xcol:1,ycol:2});
    const key=String(fields['Species & Transition']||name).replace(/\s/g,'').toLowerCase();
    const orb=orbitals.find(o=>o.replace(' ','').toLowerCase()===key)||'';
    const auger=isAugerName(key);
    const valence=/^(?:VB|ValenceBand|价带)(?:Scan)?$/i.test(key);
    if(textRows)data.warnings.push('有 '+textRows+' 行文本型数字，已严格转换选中两列并核对单调性。');
    if(valence)data.warnings.push('工作表标记为价带，请核实费米能级。该区不作芯能级匹配。');
    const unnamed=!orb&&!auger&&!valence&&!/^(survey|wide)/i.test(key);
    if(unnamed)data.warnings.push('谱表名或采集标签无法唯一指定轨道，需结合样品记录确认。');
    const meta={xlsx:true,valence,unnamed,textRows,sheet:name,unit:hy||'强度单位未注明',photon:pos('Source Energy')||(opts.axis==='ke'?opts.photon:null),pass:pos('Pass Energy'),dwell:pos('Dwell Time'),sweeps:pos('Periods'),auger,blockName:name,kinetic:opts.axis==='ke',work:opts.work||0};
    if(auger&&!meta.photon)throw Error(name+' 的俄歇区缺少可核实的光子能量，请单独导出。');
    if(meta.kinetic&&Math.abs(meta.photon-opts.photon)>.05)throw Error('光子能量与工作表记录不一致，请检查。');
    data.warnings.push('XLSX · '+name+'，第 '+opts.xcol+'、'+opts.ycol+' 列，'+meta.unit+'。未追加传输校正，未导入原工作簿拟合或背景。');
    // Some workbooks retain a saved copy under e.g. C1s1. Only merge an
    // automatically named copy with EXACTLY the same x AND y in this workbook.
    const duplicate=!want&&out.find(prev=>{
      const a=prev.meta.sheet.replace(/\s/g,'').toLowerCase(),b=name.replace(/\s/g,'').toLowerCase();
      const clone=(base,v)=>/^[a-z]{1,2}\d[spdf]$/.test(base)&&v.startsWith(base)&&/^\d+$/.test(v.slice(base.length));
      return (clone(a,b)||clone(b,a))&&(!prev.orb||!orb||prev.orb===orb)&&prev.x.length===data.x.length&&
        data.x.every((x,i)=>x===prev.x[i]&&data.y[i]===prev.y[i]);
    });
    if(duplicate){
      duplicate.orb=duplicate.orb||orb;
      duplicate.warnings.push('同工作簿 '+name+' 与 '+duplicate.meta.sheet+' 的所选两列逐点相同，已保留首表。可指定表名分别打开，勿当作独立测量。');
      continue;
    }
    out.push({...data,label:name,orb,meta});
  }
  for(const a of out)for(const b of out){
    const base=a.meta.sheet.replace(/\s/g,'').toLowerCase(),v=b.meta.sheet.replace(/\s/g,'').toLowerCase();
    if(a!==b&&/^[a-z]{1,2}\d[spdf]$/.test(base)&&v.startsWith(base)&&/^\d+$/.test(v.slice(base.length))){
      const msg='同名编号表 '+a.meta.sheet+' 与 '+b.meta.sheet+' 的数据不同，已分开保留。核实样品身份和原始 / 校正通道后再比较。';
      a.warnings.push(msg);b.warnings.push(msg);
    }
  }
  if(!out.length)throw Error('没有可用工作表。请核对表名和列号，使用至少八行连续的数值能量及强度。');
  if(skipped.length)for(const d of out)d.warnings.push('跳过非谱表、隐藏表或数据不足的表 '+skipped.join('、')+'。');
  return out;
}
