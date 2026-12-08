/* Apúntale / Turno · núcleo compartido: conexión a Supabase, login y guardado automático */
(function(){
const SB_URL='https://qyseywgvcjtbzeujcxcz.supabase.co';
const SB_KEY='sb_publishable_YcrBnOq9IpI5eQugZFIebw_bQTYbtAX';
const WA_SOPORTE='8122185310';

const sb=window.__sbMock||window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const qs=new URLSearchParams(location.search);
const BASE=location.origin+location.pathname.replace(/[^/]*$/,'');
const uuid=()=>(crypto&&crypto.randomUUID)?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^Math.random()*16>>c/4).toString(16));
const isUuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s||''));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const linkPublico=slug=>BASE+'?n='+encodeURIComponent(slug);
const linkCliente=(slug,token)=>token?BASE+'?n='+encodeURIComponent(slug)+'&c='+encodeURIComponent(token):'';
const linkPanel=(app,slug)=>BASE+app+'.html?n='+encodeURIComponent(slug)+'&panel=1';
const err=e=>{const m=String(e&&(e.message||e.error_description||e)||'Error');
  if(/fetch|network|Failed/i.test(m))return 'Sin conexión. Revisa tu internet.';
  if(/row-level security|permission/i.test(m))return 'No tienes permiso para hacer esto (¿tu cuenta está pausada?).';
  return m};

async function user(){const {data}=await sb.auth.getSession();return data&&data.session?data.session.user:null}
async function logout(){await sb.auth.signOut();location.reload()}

/* Caja de login con correo: manda link mágico y acepta código de 6 dígitos si el correo lo trae. */
function loginBox(el,titulo,sub){
  el.innerHTML=`<div class="lbox"><div class="lbrand"><svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#ff5a36"/><path d="M10 8h12v16H10z" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><path d="M13 13h6M13 17h4" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg></div>
  <h1>${esc(titulo)}</h1><p class="lsub">${esc(sub)}</p>
  <form id="lf1"><label>Tu correo<input type="email" name="email" required autocomplete="email" placeholder="tucorreo@gmail.com"></label><button class="lbtn">Mandarme mi acceso</button></form>
  <form id="lf2" hidden><p class="lsub" id="lmsg"></p><label>¿Te llegó un código? Escríbelo aquí<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456"></label><button class="lbtn">Entrar</button><button type="button" class="llink" id="lback">Usar otro correo</button></form>
  <p class="lerr" id="lerr" role="alert"></p></div>`;
  const f1=el.querySelector('#lf1'),f2=el.querySelector('#lf2'),e=el.querySelector('#lerr');let email='';
  f1.addEventListener('submit',async ev=>{ev.preventDefault();e.textContent='';email=f1.email.value.trim().toLowerCase();const b=f1.querySelector('button');b.disabled=true;b.textContent='Enviando…';
    const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.href,shouldCreateUser:true}});b.disabled=false;b.textContent='Mandarme mi acceso';
    if(error){e.textContent=err(error);return}
    f1.hidden=true;f2.hidden=false;el.querySelector('#lmsg').innerHTML=`Te mandamos un correo a <b>${esc(email)}</b>. Ábrelo en este mismo celular y toca el botón para entrar. Si no lo ves, revisa en spam.`});
  f2.addEventListener('submit',async ev=>{ev.preventDefault();e.textContent='';const token=f2.code.value.replace(/\D/g,'');if(token.length<6){e.textContent='Escribe el código completo';return}
    const {error}=await sb.auth.verifyOtp({email,token,type:'email'});if(error){e.textContent='Código incorrecto o vencido';return}location.reload()});
  el.querySelector('#lback').addEventListener('click',()=>{f2.hidden=true;f1.hidden=false});
}

async function negocio(slug){const {data,error}=await sb.from('negocios').select('*').eq('slug',String(slug||'').toLowerCase()).maybeSingle();if(error)throw error;return data}
async function registros(nid){let all=[];for(let from=0;;from+=1000){const {data,error}=await sb.from('registros').select('id,tipo,data').eq('negocio_id',nid).range(from,from+999);if(error)throw error;all=all.concat(data||[]);if(!data||data.length<1000)break}return all}

/* Guardado automático: compara lo que hay en pantalla contra lo último guardado y solo manda los cambios.
   map = {coleccionEnLaApp:'tipo'}; getCfg/setCfg leen y escriben nombre + configuración del negocio. */
function Sync(neg,map,getCfg,onStatus){
  const shadow=new Map(),S={};let cfgShadow='',timer=null,busy=false,again=false,dirty=false;
  const keyOf=t=>Object.keys(map).find(k=>map[k]===t);
  async function load(){const rows=await registros(neg.id);shadow.clear();for(const k in map)S[k]=[];
    rows.forEach(r=>{const k=keyOf(r.tipo);if(!k)return;const o={...r.data,id:r.id};S[k].push(o);const {id,...d}=o;shadow.set(r.id,JSON.stringify(d))});
    cfgShadow=JSON.stringify(getCfg());return S}
  function save(){dirty=true;clearTimeout(timer);onStatus('pend');timer=setTimeout(flush,350)}
  async function flush(){timer=null;if(busy){again=true;return}busy=true;onStatus('saving');
    try{const ups=[],seen=new Set(),objs=new Map();
      for(const k in map)for(const o of (S[k]||[])){if(!isUuid(o.id))o.id=uuid();seen.add(o.id);objs.set(o.id,o);const {id,...d}=o;const j=JSON.stringify(d);if(shadow.get(id)!==j)ups.push({id,negocio_id:neg.id,tipo:map[k],data:d,_j:j})}
      const dels=[...shadow.keys()].filter(id=>!seen.has(id));
      for(let i=0;i<ups.length;i+=400){const chunk=ups.slice(i,i+400);
        const {data,error}=await sb.from('registros').upsert(chunk.map(({_j,...r})=>r)).select('id,tipo,data');if(error)throw error;
        const back=new Map((data||[]).map(r=>[r.id,r]));
        chunk.forEach(r=>{const o=objs.get(r.id),b=back.get(r.id);if(o&&b&&b.data&&b.data.token&&!o.token){o.token=b.data.token;const {id,...d}=o;shadow.set(r.id,JSON.stringify(d))}else shadow.set(r.id,r._j)})}
      if(dels.length){const {error}=await sb.from('registros').delete().in('id',dels);if(error)throw error;dels.forEach(id=>shadow.delete(id))}
      const c=getCfg(),cj=JSON.stringify(c);if(cj!==cfgShadow){const {nombre,...config}=c;const {error}=await sb.from('negocios').update({nombre:nombre||neg.nombre,config}).eq('id',neg.id);if(error)throw error;cfgShadow=cj;neg.nombre=nombre||neg.nombre;neg.config=config}
      dirty=!!timer;onStatus(dirty?'pend':'ok')}
    catch(e){onStatus('error',err(e))}
    finally{busy=false;if(again){again=false;flush()}}}
  async function refresh(){if(dirty||busy||timer)return false;const fresh=await registros(neg.id);if(dirty||busy||timer)return false;
    shadow.clear();for(const k in map)S[k]=[];fresh.forEach(r=>{const k=keyOf(r.tipo);if(!k)return;const o={...r.data,id:r.id};S[k].push(o);const {id,...d}=o;shadow.set(r.id,JSON.stringify(d))});return true}
  return {S,load,save,flush,refresh,get dirty(){return dirty||busy||!!timer}};
}

/* Indicador de guardado */
function statusText(st,msg){return st==='saving'?'Guardando…':st==='pend'?'Guardando…':st==='error'?'⚠ '+(msg||'No se guardó'):'Guardado ✓'}

window.Core={sb,qs,BASE,uuid,isUuid,esc,err,user,logout,loginBox,negocio,registros,Sync,statusText,linkPublico,linkCliente,linkPanel,WA_SOPORTE};
})();
