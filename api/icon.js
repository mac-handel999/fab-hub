const {esc,hex,safeUrl}=require('./_lib');
const UA='FabHubBot/1.0';
const CACHE='public, max-age=86400, stale-while-revalidate=604800';
const TMO=3000;

async function getText(url,timeout=TMO){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
  try{
    const r=await fetch(url,{redirect:'follow',signal:c.signal,headers:{'user-agent':UA}});
    if(!r.ok)return null;
    const text=await r.text();
    return {text,url:r.url};
  }catch{return null}finally{clearTimeout(t)}
}
async function getBuf(url,timeout=TMO){
  const s=safeUrl(url);
  if(!s)return null;
  const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
  try{
    const r=await fetch(s,{redirect:'follow',signal:c.signal,headers:{'user-agent':UA}});
    if(!r.ok)return null;
    const ct=r.headers.get('content-type')||'';
    if(ct&&!/^image\//i.test(ct)&&!/octet-stream/i.test(ct))return null;
    const buf=await r.arrayBuffer();
    if(!buf||!buf.byteLength)return null;
    return {buf,ct:ct||'image/png'};
  }catch{return null}finally{clearTimeout(t)}
}
const abs=(h,b)=>{try{return new URL(h,b).href}catch{return null}};
const attr=(l,n)=>(l.match(new RegExp(n+'=["\']([^"\']+)','i'))||[])[1];
const sizeOf=l=>parseInt(attr(l,'sizes'))||0;

function bestLinkIcon(links,base){
  const icons=links.filter(l=>/icon/i.test(attr(l,'rel')||'')).sort((a,b)=>sizeOf(b)-sizeOf(a));
  for(const l of icons){const u=abs(attr(l,'href'),base);if(u)return u}
  return abs('/favicon.ico',base);
}
async function fromPage(domain){
  const page=await getText('https://'+domain,TMO);
  if(!page)return null;
  const links=[...page.text.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]);
  const base=page.url;
  const direct=bestLinkIcon(links,base);
  if(direct){const b=await getBuf(direct);if(b)return b}
  const mf=links.find(l=>/manifest/i.test(attr(l,'rel')||''));
  if(mf){
    const mu=abs(attr(mf,'href'),base);
    if(mu){
      const mj=await getText(mu,TMO);
      if(mj){try{
        const m=JSON.parse(mj.text);
        const ic=(m.icons||[]).sort((a,b)=>(parseInt(b.sizes)||0)-(parseInt(a.sizes)||0))[0];
        if(ic&&ic.src){const b=await getBuf(abs(ic.src,mu));if(b)return b}
      }catch{}}
    }
  }
  return null;
}
async function fromGoogle(domain){
  return getBuf(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`,TMO);
}
function hashHue(s){let h=0;for(const ch of String(s||'?'))h=(h*31+ch.charCodeAt(0))>>>0;return h%360}
function letterTile(domain){
  const n=(domain||'?').trim()||'?';
  const letter=esc([...n][0].toUpperCase());
  const hue=hashHue(domain);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="hsl(${hue},68%,46%)"/><text x="256" y="340" font-size="260" font-family="system-ui,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
  return {buf:Buffer.from(svg),ct:'image/svg+xml'};
}
module.exports=async(req,res)=>{
  const domain=req.query.domain;
  if(domain){
    const u=safeUrl('https://'+domain);
    if(!u)return res.status(400).send('bad domain');
    let data=await fromPage(domain);
    if(!data)data=await fromGoogle(domain);
    if(!data)data=letterTile(domain);
    res.setHeader('Content-Type',data.ct);
    res.setHeader('Cache-Control',CACHE);
    return res.send(Buffer.from(data.buf));
  }
  const n=String(req.query.n||'?').trim()||'?',c=hex(req.query.c)||'#0f172a';
  const letter=esc([...n][0].toUpperCase());
  res.setHeader('Content-Type','image/svg+xml');
  res.setHeader('Cache-Control',CACHE);
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${c}"/><text x="256" y="340" font-size="260" font-family="system-ui,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`);
};