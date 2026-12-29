/* First-run setup tour (replaces the boot and loading screens) */
(function(){
const COLORS=['#8b5cf6','#3b82f6','#14b8a6','#22c55e','#f59e0b','#ef4444','#ec4899'];
const get=k=>localStorage.getItem(k), accent=c=>document.documentElement.style.setProperty('--mh-accent',c);
accent(get('mh_accent')||COLORS[0]);
function finish(){localStorage.setItem('mh_tour_done','1');document.getElementById('mh-tour')?.remove();if(!isDesktopActive)unlockSystem()}
function setWall(k){const u=wallpaperRegistry[k].url;
  applyMediaToElements(u,document.getElementById('bg-video'),document.getElementById('bg-img'),true);
  updateSysSetting('homeWallpaper',k);const v=document.getElementById('bg-video');v.muted=true;v.loop=true;if(v.style.display!=='none')v.play().catch(()=>{})}
function start(){
  let step=0;const root=document.createElement('div');root.id='mh-tour';document.body.append(root);
  const steps=[
    ['Welcome to MathHacks OS','Set up your desktop in a few quick steps. What should we call you?',b=>{
      const i=document.createElement('input');i.placeholder='Your name (optional)';i.maxLength=24;i.value=get('mh_name')||'';i.oninput=()=>localStorage.setItem('mh_name',i.value.trim());b.append(i)}],
    ['Pick a color','Used for buttons and highlights.',b=>COLORS.forEach(c=>{const s=btn('',()=>{localStorage.setItem('mh_accent',c);accent(c);draw()});s.className='dot'+((get('mh_accent')||COLORS[0])===c?' on':'');s.style.background=c;s.setAttribute('aria-label',c);b.append(s)})],
    ['Choose a wallpaper','You can change it later by right-clicking the desktop.',b=>Object.entries(wallpaperRegistry).filter(([,w])=>!w.locked).forEach(([k,w])=>{const s=btn(w.name,()=>{setWall(k);draw()});s.className='wall'+(sysConfig.homeWallpaper===k?' on':'');b.append(s)})],
    ["You're ready",'Browser and Games are pinned to your taskbar. Right-click the desktop to replay this tour.',()=>{}]];
  function btn(t,f){const x=document.createElement('button');x.type='button';x.textContent=t;x.onclick=f;return x}
  function draw(){const [h,p,fill]=steps[step];const old=root.querySelector('.body')?.scrollTop||0,same=root.dataset.step==step;root.dataset.step=step;
    root.innerHTML='<div class="card" role="dialog" aria-modal="true" aria-label="Setup tour"><div class="dots">'+steps.map((_,i)=>'<i class="'+(i<=step?'on':'')+'"></i>').join('')+'</div><h2></h2><p></p><div class="body"></div><footer></footer></div>';
    root.querySelector('h2').textContent=h;root.querySelector('p').textContent=p;const b=root.querySelector('.body');fill(b);if(same)b.scrollTop=old;
    const f=root.querySelector('footer'),back=btn('Back',()=>{step--;draw()});back.style.visibility=step?'visible':'hidden';
    const next=btn(step===steps.length-1?'Open desktop':'Next',()=>{step===steps.length-1?finish():(step++,draw())});next.className='go';
    f.append(back,btn('Skip tour',finish),next)}
  draw()
}
window.replayTour=start;
addEventListener('DOMContentLoaded',()=>{const u=window.unlockSystem;let shown=false;window.unlockSystem=()=>{u();if(!shown&&!get('mh_tour_done')){shown=true;start()}};startBootSequence()});
})();
