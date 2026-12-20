// Classic loader: remains executable even when the module graph fails.
(function(){
  const button=document.getElementById('play'), label=document.getElementById('bootStatus');
  const entry=new URL('./main.js?v=2.1.1',document.currentScript.src);
  let settled=false;
  function show(message){
    if(settled)return;
    button.textContent='Reload game';
    button.disabled=false;
    button.onclick=()=>window.location.reload();
    label.textContent=message;
    label.hidden=false;
  }
  if(location.protocol==='file:'){
    show('This game must be served through HTTP or HTTPS. Open the hosted folder URL, not index.html from disk.');
    return;
  }
  const watchdog=setTimeout(()=>{if(!settled){label.hidden=false;label.textContent='The office is still loading. If it stays here, reload and check that the server is delivering the game scripts and images.';}},24000);
  import(entry.href).then(mod=>mod.startup).then(()=>{
    settled=true;clearTimeout(watchdog);label.hidden=true;
  }).catch(async(error)=>{
    clearTimeout(watchdog);
    console.error('Office startup failed',error);
    show('Could not start the office: '+String(error?.message??error).slice(0,190));
    try{
      const r=await fetch(entry.href,{cache:'no-store',signal:AbortSignal.timeout(5000)});
      if(!r.ok)show('The host returned HTTP '+r.status+' for main.js. Re-extract the ZIP into this game folder.');
      else if(!/(?:javascript|ecmascript)/i.test(r.headers.get('content-type')??''))
        show('The host serves main.js as '+(r.headers.get('content-type')||'an unknown type')+'. Configure .js as text/javascript, and check that a rewrite rule is not serving HTML in its place.');
    }catch{}
  });
})();
