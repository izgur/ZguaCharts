window.lucide?.createIcons();
document.addEventListener('DOMContentLoaded',()=>window.lucide?.createIcons(),{once:true});
document.querySelectorAll('details.zgua-site-menu').forEach(menu=>{
 let timer;
 menu.addEventListener('pointerenter',()=>{if(matchMedia('(hover:hover)').matches){clearTimeout(timer);timer=setTimeout(()=>{menu.open=true;},180);}});
 menu.addEventListener('pointerleave',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!menu.contains(document.activeElement))menu.open=false;},200);});
 menu.querySelector('summary').addEventListener('click',()=>clearTimeout(timer));
 document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target)){clearTimeout(timer);menu.open=false;}});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){clearTimeout(timer);menu.open=false;menu.querySelector('summary').focus();}});
});
