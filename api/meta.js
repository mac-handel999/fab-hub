const {safeUrl,get,hex}=require('./_lib');
const pick=(h,re)=>(h.match(re)||[])[1];
module.exports=async(req,res)=>{
const url=safeUrl(req.query.url||'');if(!url)return res.status(200).json({ok:false,reason:'invalid or private URL'});
try{const r=await get(url),html=(await r.text()).slice(0,300000),base=r.url;
const abs=(h,b=base)=>{try{return new URL(h,b).href}catch{return null}};
const attr=(l,n)=>pick(l,new RegExp(n+'=["\']([^"\']+)','i'));
let name=pick(html,/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i)||pick(html,/<title[^>]*>([^<]+)/i);
let color=pick(html,/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{3,6})/i),icon=null;
const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]);
const size=l=>parseInt(attr(l,'sizes'))||0;

// Priority 1: apple-touch-icon (best for home screen)
const apple=links.filter(l=>/apple-touch-icon/i.test(attr(l,'rel')||'')).sort((a,b)=>size(b)-size(a))[0];
if(apple)icon=abs(attr(apple,'href'));

// Priority 2: manifest icons (192 and 512 preferred)
const mf=links.find(l=>/manifest/i.test(attr(l,'rel')||''));
if(mf){try{const mu=abs(attr(mf,'href')),m=await(await get(mu)).json();
name=m.short_name||m.name||name;color=m.theme_color||color;
const icons=(m.icons||[]).map(ic=>({...ic,_s:parseInt(ic.sizes)||0})).sort((a,b)=>b._s-a._s);
// Prefer 192 or 512
const best=icons.find(ic=>ic._s===192||ic._s===512)||icons[0];
if(best)icon=abs(best.src,mu)}catch{}}

// Priority 3: regular icon/favicon links
if(!icon){const best=links.filter(l=>/icon/i.test(attr(l,'rel')||'')&&!/apple-touch/i.test(attr(l,'rel')||'')).sort((a,b)=>size(b)-size(a))[0];
if(best)icon=abs(attr(best,'href'));}

// Priority 4: og:image (last resort, may not be square/icon)
if(!icon){const og=pick(html,/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
if(og)icon=abs(og);}

res.setHeader('Cache-Control','s-maxage=3600');
const host=new URL(base).hostname.replace(/^www\./,'');
res.json({ok:true,name:(name||new URL(base).hostname).trim().slice(0,40),url:base,color:hex(color)||'#0f172a',icon:icon||'/api/icon?domain='+encodeURIComponent(host)})
}catch{res.status(200).json({ok:false,reason:'unreachable'})}};