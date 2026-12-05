// Match printed manufacturer color codes, not arbitrary retail barcode substrings.
function identifyLabel(text, rows, catalog){
 const tokens=new Set(text.match(/\b\d{5}\b/g)||[]);
 const normalize=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
 const t=normalize(text);
 const has=s=>{let n=normalize(s);return n&&new RegExp('(?:^|[^a-z0-9])'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^a-z0-9+])').test(t)};
 const local=rows.filter(r=>r.code&&tokens.has(r.code));
 const official=catalog.filter(r=>tokens.has(r.code));
 if(/\bsunlu\b/i.test(text)){let m=local.filter(r=>normalize(r.brand)==='sunlu');return m.length===1?m[0]:null;}
 const codes=new Set([...local,...official].map(r=>r.code));
 if(codes.size>1)return null;
 if(codes.size===1){if(local.length===1)return local[0];if(local.length>1)return null;if(official.length===1&&!official[0].material.includes('2.85'))return official[0];return null;}
 let matches=[...catalog,...rows].filter(r=>has(r.material)&&has(r.color)&&!r.material.includes('2.85'));
 if(!/\bbambu\b/i.test(text))matches=matches.filter(r=>rows.includes(r));
 const unique=new Map(matches.map(r=>[[r.brand,r.material,r.color].map(normalize).join('|'),r]));
 return unique.size===1?[...unique.values()][0]:null;
}
