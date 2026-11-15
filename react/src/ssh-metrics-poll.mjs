// One timer and one in-flight request per connection, shared by all SSH panels.
const subscriptions=new Map();
export function subscribeSshMetrics(id,read,listener){let entry=subscriptions.get(id);if(!entry){entry={listeners:new Set(),read,timer:null,last:null,closed:false};subscriptions.set(id,entry);}entry.read=read;entry.listeners.add(listener);if(entry.last)listener(entry.last);
 if(!entry.started){entry.started=true;const poll=async()=>{const started=performance.now();let value;try{value=await entry.read(id);}catch(error){value={sampledAt:Date.now(),reason:error.message||'监控采样失败'};}if(entry.closed)return;entry.last=value;for(const notify of entry.listeners)notify(value);entry.timer=setTimeout(poll,Math.max(0,2000-(performance.now()-started)));};poll();}
 return ()=>{entry.listeners.delete(listener);if(!entry.listeners.size){entry.closed=true;clearTimeout(entry.timer);if(subscriptions.get(id)===entry)subscriptions.delete(id);}};
}
