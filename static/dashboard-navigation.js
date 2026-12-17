(function(root){
  'use strict';
  function setUser(user){
    const name=String(user?.first_name||user?.name||'').trim().slice(0,80);
    try{if(name)sessionStorage.setItem('zgua-menu-display-name',name);else sessionStorage.removeItem('zgua-menu-display-name');}catch{}
    render(name);
  }
  function render(name){
    document.querySelectorAll('[data-dashboard-name]').forEach(label=>{
      label.textContent=name?name+(name.toLowerCase().endsWith('s')?"'":"'s")+' Dashboard':"Igor's Dashboard";
      label.closest('a').title=label.textContent;
    });
  }
  let name='';try{name=sessionStorage.getItem('zgua-menu-display-name')||'';}catch{}
  render(name);root.ZguaNavigation={setUser};
})(window);
