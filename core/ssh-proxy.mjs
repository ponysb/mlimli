import net from 'node:net';
// Bounded reader also handles proxy responses split across TCP packets.
function reader(socket) {
 let data=Buffer.alloc(0),pending=null;
 const fail=error=>{if(pending){pending.reject(error);pending=null;}};
 const pump=()=>{if(!pending)return;const size=typeof pending.size==='function'?pending.size(data):pending.size;if(size&&data.length>=size){const p=pending;pending=null;const result=data.subarray(0,size);data=data.subarray(size);p.resolve(result);}};
 const onData=chunk=>{data=Buffer.concat([data,chunk]);if(data.length>32768){fail(new Error('代理响应过大'));socket.destroy();return;}pump();};
 const onError=()=>fail(new Error('代理连接失败')),onClose=()=>fail(new Error('代理连接关闭'));
 socket.on('data',onData);socket.on('error',onError);socket.on('close',onClose);
 return {read:size=>new Promise((resolve,reject)=>{pending={size,resolve,reject};pump();}),done(){socket.pause();socket.off('data',onData);socket.off('error',onError);socket.off('close',onClose);if(data.length)socket.unshift(data);}};
}
export async function connectProxy(proxy, destination, password) {
 const socket=net.connect({host:proxy.host,port:proxy.port});const timer=setTimeout(()=>socket.destroy(new Error('代理握手超时')),12000);const r=reader(socket);
 try {
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('error',reject);});
  if(proxy.type==='http') {
   const authority=net.isIPv6(destination.host)?`[${destination.host}]:${destination.port}`:`${destination.host}:${destination.port}`;
   const auth=proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(proxy.username+':'+(password||'')).toString('base64')}\r\n` : '';
   socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n${auth}\r\n`);
   const response=await r.read(data=>{const end=data.indexOf('\r\n\r\n');return end<0?0:end+4;});
   if(!/^HTTP\/1\.[01] 200\b/.test(response.toString()))throw new Error('HTTP CONNECT 代理拒绝连接或认证失败');
  } else {
   socket.write(Buffer.from(proxy.username?[5,1,2]:[5,1,0]));const hello=await r.read(2);
   if(hello[0]!==5 || hello[1] !== (proxy.username?2:0))throw new Error('SOCKS5 认证方式不支持');
   if(proxy.username){const user=Buffer.from(proxy.username),pass=Buffer.from(password||'');if(user.length>255||pass.length>255)throw new Error('SOCKS5 凭据过长');socket.write(Buffer.concat([Buffer.from([1,user.length]),user,Buffer.from([pass.length]),pass]));if((await r.read(2))[1]!==0)throw new Error('SOCKS5 认证失败');}
   const name=Buffer.from(destination.host);if(name.length>255)throw new Error('目标域名过长');const port=Buffer.alloc(2);port.writeUInt16BE(destination.port);socket.write(Buffer.concat([Buffer.from([5,1,0,3,name.length]),name,port]));
   const reply=await r.read(4);if(reply[0]!==5||reply[1]!==0)throw new Error('SOCKS5 代理拒绝连接');
   if(reply[3]===1)await r.read(6);else if(reply[3]===4)await r.read(18);else if(reply[3]===3){const len=await r.read(1);await r.read(len[0]+2);}else throw new Error('SOCKS5 响应无效');
  }
  r.done();clearTimeout(timer);return socket;
 }catch(error){r.done();clearTimeout(timer);socket.destroy();throw error;}
}
