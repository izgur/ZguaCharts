const fs=require('fs');
const path=require('path');

function lastRecord(file){
  if(!fs.existsSync(file))return null;
  const fd=fs.openSync(file,'r');
  try{
    const size=fs.fstatSync(fd).size;if(!size)return null;
    for(let length=Math.min(size,65536);;length=Math.min(size,length*2)){
      if(length>8*1024*1024)throw Error('Observer record exceeds 8MB guard');
      const buffer=Buffer.alloc(length);fs.readSync(fd,buffer,0,length,size-length);
      const text=buffer.toString('utf8').trimEnd(),boundary=text.lastIndexOf('\n');
      if(boundary>=0||length===size)return JSON.parse(text.slice(boundary+1));
    }
  }finally{fs.closeSync(fd);}
}

function needsObservation(dir,seconds,now=Date.now()){
  if(!Number.isInteger(seconds)||seconds<300)throw Error('Invalid observer interval');
  const stateFile=path.join(dir,'research-observer.json');
  if(!fs.existsSync(stateFile))return true;
  const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
  const to=Math.floor(now/(seconds*1000))*seconds;
  if(to<=state.start)return false;
  if(!fs.existsSync(path.join(dir,`observer-${to}.started.json`)))return true;
  const last=lastRecord(path.join(dir,'research-observer-ledger.jsonl'));
  if(!last||last.to!==to)throw Error('Started observer interval has no matching completed ledger; audit required, no automatic retry');
  return false;
}
module.exports={lastRecord,needsObservation};
