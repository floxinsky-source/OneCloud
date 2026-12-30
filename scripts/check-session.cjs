// Exercise the actual OS encryption across two launches in a throwaway profile.
// Parent process runs in Node, children run in Electron, neither contacts a service.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");

async function testStorage(){
  const {app} = require("electron");
  const folder = process.argv[2];
  const mode = process.argv[3];
  assert(folder && /^oc-session-/.test(path.basename(folder)));
  assert.equal(path.dirname(path.resolve(folder)),path.resolve(os.tmpdir()));
  app.setPath("userData", folder);
  await app.whenReady();
  const vault = require(path.join(folder,"token.cjs"));
  const client = {clientId:"qa-public-example", clientSecret:"test-only-private-example"};
  const tokens = {access:"test-only-access", refresh:"test-only-refresh", expiresAt:2222222222222, clientId:client.clientId};
  const user = {id:1234,username:"Demo"};
  if(mode==="write"){
    await vault.configure(client.clientId,client.clientSecret);
    await vault.saveSession(tokens,user,()=>true);
    assert.deepEqual(await vault.clientConfig(),client);
    assert.deepEqual(await vault.readSession(),tokens);
    const raw=fs.readFileSync(path.join(folder,"auth.json"),"utf8");
    for(const value of [client.clientSecret,tokens.access,tokens.refresh]){
      assert(!raw.includes(value),"Unexpected plaintext in auth.json");
    }
  } else {
    assert.equal(mode,"restore");
    assert.deepEqual(await vault.clientConfig(),client);
    assert.deepEqual(vault.readProfile(),user);
    assert.deepEqual(await vault.readSession(),tokens);
    await assert.rejects(()=>vault.saveSession({...tokens,access:"rejected"},null,()=>false));
    assert.deepEqual(await vault.readSession(),tokens);
    await vault.saveSession({...tokens,refresh:"test-only-renewed"},null,()=>true);
    assert.deepEqual(vault.readProfile(),user);
    assert.equal((await vault.readSession()).refresh,"test-only-renewed");
    vault.clearAuth();
    assert.equal(await vault.readSession(),null);
    assert.equal(vault.readProfile(),null);
    assert.deepEqual(await vault.clientConfig(),client);
  }
}
async function run(){
  const {spawnSync} = require("node:child_process");
  const {build} = await import("vite");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),"oc-session-"));
  try{
    await build({configFile:false,logLevel:"warn",build:{
      outDir:folder, emptyOutDir:false,
      lib:{entry:path.resolve(__dirname,"../src/main/token.ts"),formats:["cjs"],fileName:()=>"token.cjs"},
      rolldownOptions:{external:["electron",/^node:/]}
    }});
    const env = {...process.env};
    delete env.SOUNDCLOUD_CLIENT_ID;
    delete env.SOUNDCLOUD_CLIENT_SECRET;
    delete env.ELECTRON_RUN_AS_NODE;
    for(const mode of ["write","restore"]){
      if (mode==="restore") assert(fs.existsSync(path.join(folder,"Local State")),"The OS key index was not saved");
      const result = spawnSync(require("electron"),[__filename,folder,mode],{env,stdio:"inherit",windowsHide:true,timeout:30000});
      if(result.error)throw result.error;
      assert.equal(result.status,0,"Session check failed during "+mode);
    }
    console.log("Encrypted storage, restart, refresh, cancellation and logout OK");
  }finally{
    const absolute = path.resolve(folder);
    if(path.dirname(absolute)===path.resolve(os.tmpdir()) && /^oc-session-[a-zA-Z0-9]{6}$/.test(path.basename(absolute))){
      fs.rmSync(absolute,{recursive:true,force:true,maxRetries:4});
    }
  }
}
if(process.versions.electron){
  const {app} = require("electron");
  testStorage().then(()=>app.quit()).catch(err=>{console.error(err);app.exit(1)});
} else {
  run().catch(err=>{console.error(err);process.exitCode=1});
}
