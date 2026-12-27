// All coordinates are schematic. Drive every motion from the same SVG clock.
function scene(row){
  const [id,,,,,,,,source,signal,axis,note]=row;
  const mint='#64e4d2', gold='#ffc676', violet='#c7afff', pale='#b2c3db';
  const line=(d,c=pale,w=2,more='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${more}/>`;
  const box=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${c}"/>`;
  const label=(x,y,s,c=pale,n=14)=>`<text x="${x}" y="${y}" text-anchor="middle" fill="${c}" font-size="${n}">${s}</text>`;
  const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const move=(d,c=gold,time=1.5,r=4)=>`<circle r="${r}" fill="${c}"><animateMotion path="${d}" dur="${time}s" repeatCount="indefinite"/></circle>`;
  const ray=(d,c=gold)=>line(d,c,1.7,'opacity=".57"')+move(d,c);
  const trace=(d,c=mint)=>line(d,c,3,'opacity=".55"')+
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="3" pathLength="1" stroke-dasharray="1 1"><animate attributeName="stroke-dashoffset" values="1;0" dur="6s" repeatCount="indefinite"/></path>`+move(d,c,6,5);
  const pulse=(x,y,c)=>`<circle cx="${x}" cy="${y}" r="4" stroke="${c}" fill="none" stroke-width="2"><animate attributeName="r" values="4;29" dur="1.5s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1.5s" repeatCount="indefinite"/></circle>`;
  const wave=(x,y,n,period,a,decay=0)=>Array.from({length:n+1},(_,i)=>`${i?'L':'M'}${x+i} ${(y+Math.sin(i*6.283/period)*a*Math.exp(-i*decay)).toFixed(1)}`).join('');
  const peaks=(list)=>'M301 183 '+list.map(([x,h,w])=>`L${x-w} 183 C${x-3} 183 ${x-w*.48} ${183-h} ${x} ${183-h} S${x+3} 183 ${x+w} 183`).join(' ')+' L524 183';
  const film=box(48,145,174,13,'#647597')+box(48,133,174,10,mint);
  let art='', plot='';
  if(['jv','jvt','eqe','eqet','joint','jointt'].includes(id)){
    const dual=['jvt','eqet','jointt'].includes(id);
    const check=id.startsWith('joint');
    const wires=line('M69 96 H35 V169 H235 V141 H205',pale);
    art=wires+box(60,93,150,8,'#98adcd')+box(60,103,150,dual?14:32,'#288980')+
        (dual?box(60,118,150,3,gold)+box(60,122,150,13,'#7461b1'):'')+box(60,137,150,9,'#98adcd')+
        move('M69 96 H35 V169 H235 V141 H205',mint,3)+dot(135,169,19,'#354765')+label(135,174,check?'Jsc':'A','#fff',15);
    for(const x of [90,135,180]) art+=ray(`M${x-24} 48 L${x} ${dual&&x>100?130:109}`,x===90?gold:id.startsWith('eqe')?violet:gold);
    if(id.startsWith('jv')){
      plot=trace(dual?'M301 63 C430 63 458 68 476 91 S497 151 520 190':'M301 63 C440 63 465 65 487 96 Q504 120 520 190');
      art+=label(196,185,'V →',gold);
    }else if(check){
      plot=line('M300 81 H524',pale,2,'stroke-dasharray="5 5"')+label(498,check&&dual?56:74,'Jsc')+
        trace(dual?'M301 189 C355 189 360 68 442 68 H524':'M301 189 C367 189 394 84 495 84 H524');
      if(dual)plot+=trace('M301 189 H363 C437 189 454 85 524 85',gold);
    }else{
      plot=trace(dual?'M301 186 C322 70 346 60 368 63 S405 73 426 185 H524':'M301 186 C325 73 333 63 367 61 S449 60 462 66 S479 178 524 186');
      if(dual)plot+=trace('M301 189 H363 C410 182 410 75 448 75 S490 86 501 154 L524 186',gold);
    }
    if(dual&&!id.startsWith('jv')){
      const en=dialog.lang==='en';
      plot+=label(check?414:352,52,en?'Top':'\u9876\u7ed3',mint,13)+label(475,131,en?'Bottom':'\u5e95\u7ed3',gold,13);
    }
  }else if(['xrd','gix','edxrd'].includes(id)){
    const y=id==='gix'?120:56;
    art=film+line('M48 164 H222 M48 177 H222','#7183a4',3)+ray(`M23 ${y} L132 132`)+ray('M132 132 L228 56',mint)+box(215,43,34,10,mint);
    if(id==='edxrd')art+=ray('M22 66 L126 132',violet)+ray('M22 76 L120 132',mint);
    if(id==='xrd')art+=line('M23 70 L132 146 L228 70',violet,1.5)+label(136,75,'2d sin θ = nλ');
    plot=trace(peaks(id==='gix'?[[355,84,16],[436,116,13],[503,41,10]]:[[339,47,12],[393,124,12],[451,65,15],[497,34,11]]));
  }else if(['gi','az'].includes(id)){
    art=box(30,43,210,150,'#243755');
    for(const r of [42,76,96])art+=line(`M${135-r} 175 a${r} ${r} 0 0 1 ${r*2} 0`,r===76?mint:'#627ca2',r===76?6:3);
    art+=line('M86 117 Q134 80 184 117',gold,6)+dot(135,175,8,'#101c36');
    if(id==='gi')art+='<path d="M135 175 L174 71 L218 93 Z" fill="#ffd69b" opacity=".19"/>'+ray('M135 175 L198 85',gold);
    else art+=move('M59 175 A76 76 0 0 1 211 175',gold,3,7);
    plot=trace(id==='az'?'M301 177 C369 176 370 61 412 61 S465 177 524 177':peaks([[360,42,16],[423,124,15],[482,68,14]]));
  }else if(['pl','trpl','el','plqy'].includes(id)){
    const sphere=id==='plqy';
    art=sphere?line('M62 119 a73 73 0 1 0 146 0 a73 73 0 1 0 -146 0',pale,5)+box(110,121,50,9,mint):film;
    if(id==='el')art+=ray('M40 110 H135',mint)+ray('M230 110 H135',violet)+label(39,95,'e⁻',mint)+label(231,95,'h⁺',violet);
    else art+=ray('M24 56 L135 118',violet);
    if(id==='trpl')art+=line('M24 86 H43 V47 H49 V86 H76',violet);
    art+=pulse(135,117,gold)+ray(sphere?'M135 117 L164 54 L64 130 L160 187 L207 106':'M135 117 Q145 101 157 105 T179 92 T200 80 T221 65');
    plot=trace(id==='trpl'?'M301 182 L307 52 C318 147 363 178 524 184':peaks(sphere?[[337,128,11],[448,72,55]]:[[416,125,89]]),gold);
  }else if(['survey','core'].includes(id)){
    art=film+ray('M25 49 L120 131',violet)+label(83,56,'hν',violet)+ray('M120 131 L190 63',mint)+label(174,111,'e⁻',mint,18)+line('M177 51 L205 80 M185 43 L213 72',pale,6)+pulse(120,132,mint);
    plot=trace(peaks(id==='core'?[[374,79,30],[448,129,34]]:[[330,45,7],[356,90,12],[398,36,16],[422,20,8],[460,125,12],[505,54,9]]));
  }else if(['ir','raman'].includes(id)){
    const ir=id==='ir';
    art=ray(wave(14,120,88,22,9),gold)+line('M110 120 H171',pale,5)+dot(110,120,16,mint)+
      `<circle cy="120" r="19" fill="${violet}"><animate attributeName="cx" values="158;181;158" dur=".75s" repeatCount="indefinite"/></circle>`+
      (ir?ray(wave(196,120,62,22,4)): `<g transform="rotate(-48 165 114)">${ray(wave(187,114,86,31,10),mint)}</g>`);
    plot=trace(peaks(ir?[[351,55,37],[435,118,17],[462,58,9],[492,75,14]]:[[344,54,10],[397,121,11],[437,73,9],[477,41,10]]));
  }else if(id==='nmr2'){
    art=line('M30 166 H51 V70 H60 V166 H114 V70 H123 V166 H152')+trace(wave(152,137,94,17,35,.024),gold)+label(88,106,'t₁')+label(201,85,'t₂');
    plot=line('M317 62 L514 182',pale,1,'stroke-dasharray="5 5"')+label(318,54,'F₁');
    for(const [x,y] of [[349,82],[467,154],[349,154],[467,82]])plot+=dot(x,y,7,mint)+pulse(x,y,mint);
  }else if(id==='qnmr'){
    art=box(47,62,52,122,'#584865')+box(144,62,69,122,'#285762')+trace('M25 180 H50 Q66 180 73 102 Q80 180 99 180 H145 Q171 180 178 66 Q185 180 213 180 H246')+label(73,86,'A',gold)+label(179,54,'B',mint);
    plot=trace(peaks([[357,75,23],[456,114,31]]))+trace('M301 165 H336 C359 165 355 125 377 125 H426 C457 125 452 62 487 62 H524',gold);
  }else{
    art=line('M20 167 H38 V64 H47 V167 H67',gold,3)+trace(wave(67,119,179,23,64,.018))+label(196,78,'FID');
    plot=trace(peaks([[342,68,8],[363,35,7],[418,125,9],[436,85,8],[491,54,12]]));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 550 240" role="img" aria-label="${source} · ${signal}" stroke-linejoin="round" stroke-linecap="round">
    ${label(135,26,source,'#fff',15)}${art}${label(135,220,note)}
    <g id="profile">${label(411,26,signal,'#fff',15)}
    ${line('M302 78 H525 M302 116 H525 M302 154 H525','#32425c',1)}
    ${line('M300 46 V190 H528',pale,1.5)}${plot}
    ${label(411,220,axis)}</g></svg>`;
}
