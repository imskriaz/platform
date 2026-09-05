function lum(hex) {
  const c = hex.replace('#','');
  const rgb = [0,2,4].map(i => parseInt(c.slice(i,i+2),16)/255).map(v => v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4));
  return 0.2126*rgb[0] + 0.7152*rgb[1] + 0.0722*rgb[2];
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x,y)=>y-x);
  return (l1+0.05)/(l2+0.05);
}
const cands = ['#8b99ad','#7a8aa0','#6f7f96','#67788f','#5f7188','#587c7c'];
for (const c of cands) console.log(`${c} on #ffffff = ${ratio(c,'#ffffff').toFixed(2)}:1  on #f7f9fc = ${ratio(c,'#f7f9fc').toFixed(2)}:1`);
console.log('--- dark ---');
for (const c of ['#5e7088','#6c7f98','#7893af']) console.log(`${c} on #0f182a = ${ratio(c,'#0f182a').toFixed(2)}:1  on #0a101e = ${ratio(c,'#0a101e').toFixed(2)}:1`);
// text-2 check too
console.log('--- text-2 ---');
for (const c of ['#4b5agricole'.length?'#4b5a71':'#4b5a71']) console.log(`${c} on #ffffff = ${ratio(c,'#ffffff').toFixed(2)}:1`);
