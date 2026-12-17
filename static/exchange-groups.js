(function(root){
 'use strict';
 function groups(sources){
  const result=new Map();
  for(const [id,info]of Object.entries(sources||{})){
   const name=info.exchange||info.label||id;
   if(!result.has(name))result.set(name,{id,name,sources:[]});
   result.get(name).sources.push(id);
  }
  const rank=id=>sources[id]?.marketType==='Spot'||/_spot$/.test(id)?0:/coinm|inverse|usdc/i.test(id)?3:1;
  return [...result.values()].map(group=>{group.sources.sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b));group.id=group.sources[0];return group;});
 }
 function members(sources,id){return groups(sources).find(group=>group.sources.includes(id))?.sources||[id];}
 function representative(sources,id){return groups(sources).find(group=>group.sources.includes(id))?.id||id;}
 const api={groups,members,representative};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 root.ExchangeGroups=api;
})(typeof window==='undefined'?globalThis:window);
