const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// Passwords are independent system credentials. No command line or plaintext file is used.
function createSystemSshVault({dataRoot, legacy, Entry: suppliedEntry}) {
  let Entry=suppliedEntry;
  try { Entry ||= require('@napi-rs/keyring').AsyncEntry; } catch {
    try { Entry ||= require(require('node:path').join(process.resourcesPath,'client','node_modules','@napi-rs/keyring')).AsyncEntry; } catch {}
  }
  const service='mli.ssh.'+crypto.createHash('sha256').update(path.resolve(dataRoot)).digest('hex').slice(0,16);
  const entry=id=>{if(!/^[\w-]{1,80}$/.test(id))throw new Error('无效 SSH 连接');if(!Entry)throw new Error('系统钥匙串不可用，密码未保存');return new Entry(service,id);};
  const target=c=>JSON.stringify([c.host,c.port,c.username,c.authMode]);
  async function save(c,password) {
    if(c.authMode!=='password'||typeof password!=='string'||!password||password.length>16384)throw new Error('请输入有效密码');
    const record=JSON.stringify({target:target(c),password});
    const item=entry(c.id);await item.setPassword(record);
    if(await item.getPassword()!==record)throw new Error('系统钥匙串写入验证失败');
    legacy.remove(c.id);
  }
  async function read(c) {
    let record=await entry(c.id).getPassword();
    if(!record){const old=legacy.read(c);if(old){await save(c,old);return old;}return null;}
    try {const value=JSON.parse(record);return value.target===target(c)?value.password:null;}
    catch {throw new Error('系统钥匙串凭据损坏，请重新保存');}
  }
  async function remove(id){if(Entry)await entry(id).deleteCredential();legacy.remove(id);}
  return {available:()=>Boolean(Entry),save,read,remove,has:async c=>Boolean(await read(c))};
}
module.exports={createSystemSshVault};
