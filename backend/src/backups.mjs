import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { open, lstat, mkdtemp, readdir, realpath, rename, rm, statfs, unlink } from "node:fs/promises";
import { join, dirname } from "node:path";
import { pipeline } from "node:stream/promises";
import { getAppSetting, saveAppSetting } from "./control.mjs";

const engines = ["postgresql","mongodb"];
const root = "/backups";
const recipientPattern = /^age1(?:[023456789acdefghjklmnpqrstuvwxyz]{58}|pq1[023456789acdefghjklmnpqrstuvwxyz]{1952})$/;
const filePattern = /^ga-(postgresql|mongodb)-\d{13}-[a-f0-9-]{36}\.tar\.gz\.age$/;
const defaults = () => Object.fromEntries(engines.map(engine=>[engine,{
  frequency:"disabled",time:"",directory:root+"/"+engine,retentionDays:30,recipient:"",armed:false
}]));

export async function browse(directory, base=root) {
  if (typeof directory!=="string" || directory.length>240 ||
      !(directory===base || directory.startsWith(base+"/")) ||
      directory.slice(base.length).split("/").slice(1).some(part=>!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)) ||
      await realpath(directory)!==directory) throw Error("invalid directory");
  const folders=[],files=[];
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
    const path=join(directory,entry.name);
    if (entry.isDirectory() && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(entry.name)) folders.push(path);
    if (entry.isFile()) {
      const stat=await lstat(path);
      if (stat.isFile()) files.push({name:entry.name,bytes:stat.size,modified:stat.mtime});
    }
  }
  return {directory,parent:directory===base?null:dirname(directory),folders:folders.sort(),
    files:files.sort((a,b)=>b.modified-a.modified)};
}

export function dueSlot(policy,timezone,date=new Date()) {
  if (policy?.armed!==true || !["daily","weekly"].includes(policy.frequency)) return null;
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{
    timeZone:timezone,weekday:"short",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).formatToParts(date).map(p=>[p.type,p.value]));
  if (policy.frequency==="weekly" && parts.weekday!=="Sun") return null;
  return parts.hour+":"+parts.minute===policy.time ? [parts.year,parts.month,parts.day].join("-") : null;
}

export async function prune(engine,dir,days,keep,base=root) {
  if (!engines.includes(engine) || !Number.isInteger(days) || days<1 || days>3650 ||
      filePattern.exec(keep)?.[1]!==engine) throw Error("invalid retention");
  const {files}=await browse(dir,base);
  if (!files.some(f=>f.name===keep && f.bytes>0)) throw Error("missing archive");
  for (const file of files) {
    if (file.name!==keep && filePattern.exec(file.name)?.[1]===engine &&
        file.modified.getTime()<Date.now()-days*86400000) await unlink(join(dir,file.name));
  }
}

const env = {PATH:process.env.PATH,LANG:"C",GOMAXPROCS:"1"};
function start(program,args,extra={},fds=[]) {
  const proc=spawn(program,args,{env:{...env,...extra},stdio:["pipe","pipe","ignore",...fds],timeout:3600000,killSignal:"SIGKILL"});
  const done=new Promise((resolve,reject)=>{
    proc.once("error",reject);
    proc.once("close",code=>code===0 ? resolve() : reject(Error(program+" failed")));
  });
  proc.stdin.on("error",()=>{});
  return {proc,done};
}

async function checkRecipient(value) {
  if (!recipientPattern.test(value)) throw Error("invalid key");
  const {proc,done}=start("age",["-r",value]);
  proc.stdout.resume();
  proc.stdin.end();
  await done;
}

async function dump(engine,target,mongo,directory,run) {
  const volumes=await Promise.all([statfs(dirname(target)),statfs(directory)]);
  let task,handle;
  if (engine==="postgresql") {
    const url=new URL(process.env.ANALYTICS_HISTORY_URL);
    task=run("pg_dump",["--no-password","--format=custom","--compress=0"],{
      PGHOST:url.hostname,PGPORT:url.port||"5432",PGDATABASE:decodeURIComponent(url.pathname.slice(1)),
      PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGCONNECT_TIMEOUT:"10"
    });
    task.proc.stdin.end();
  } else {
    const {uri,database}=mongo();
    // The URI lives only in an unlinked file passed as an inherited descriptor.
    const config=join("/tmp","ga-"+randomUUID());
    handle=await open(config,"wx+",0o600);
    try {
      await unlink(config);
      await handle.writeFile("uri: "+JSON.stringify(uri)+"\n");
      task=run("mongodump",["--config=/proc/self/fd/3","--archive","--numParallelCollections=1","--db="+database],{},[handle.fd]);
    } catch (error) { await handle.close(); throw error; }
    task.proc.stdin.end();
  }
  let remaining=Math.floor((Math.min(...volumes.map(f=>f.bavail*f.bsize))-2*1024**3)/2);
  try {
    await Promise.all([task.done,pipeline(task.proc.stdout,async function* (source){
      for await (const chunk of source) {
        remaining-=chunk.length;
        if (remaining<0) throw Error("space");
        yield chunk;
      }
    },createWriteStream(target,{flags:"wx",mode:0o600}))]);
  } finally {
    if (task.proc.exitCode==null) task.proc.kill();
    await handle?.close();
  }
}

// Only the authenticated age stream leaves the private working directory.
export async function packageDump(work,entry,recipient,filename) {
  const tar=start("tar",["-czf","-","-C",work,entry]);
  const age=start("age",["-r",recipient]);
  tar.proc.stdin.end();
  try {
    await Promise.all([tar.done,age.done,pipeline(tar.proc.stdout,age.proc.stdin),
      pipeline(age.proc.stdout,createWriteStream(filename,{flags:"wx",mode:0o600}))]);
  } finally {
    for (const {proc} of [tar,age]) if (proc.exitCode==null) proc.kill();
  }
}

export async function execute(engine,policy,mongo,run=start,base=root) {
  if (!engines.includes(engine)) throw Error("invalid engine");
  const {directory,retentionDays,recipient}=policy;
  await browse(directory,base);
  await checkRecipient(recipient);
  const work=await mkdtemp("/tmp/.ga-");
  const entry=engine+(engine==="mongodb"?".archive":".dump");
  const name=`ga-${engine}-${Date.now()}-${randomUUID()}.tar.gz.age`;
  const partial=join(directory,"."+name);
  try {
    await dump(engine,join(work,entry),mongo,directory,run);
    if (!(await lstat(join(work,entry))).size) throw Error("empty");
    await packageDump(work,entry,recipient,partial);
    await rename(partial,join(directory,name));
  } finally { await rm(work,{recursive:true,force:true}); await rm(partial,{force:true}); }
  try { await prune(engine,directory,retentionDays,name,base); }
  catch { return {state:"retention-error",name}; }
  return {state:"complete",name};
}

export function registerBackups(app,{adminOnly,settings,mongo,mode}) {
  const policies=async()=>{
    const saved=await getAppSetting("backup_policies");
    const result=defaults();
    for (const engine of engines) {
      const plan=saved?.[engine];
      if (plan) result[engine]={...result[engine],...plan,armed:plan.armed===true && !!plan.recipient};
    }
    return result;
  };
  const stateKey=e=>"backup_last_"+e;
  let running=null;
  let timer;
  const options={preHandler:adminOnly};
  const path="/analytics/api/admin/backups";
  app.get(path,options,async()=>({
    timezone:(await settings()).timezone,policies:await policies(),available:mode==="production",
    results:Object.fromEntries(await Promise.all(engines.map(async e=>[e,await getAppSetting(stateKey(e))])))
  }));
  app.get(path+"/files",options,async(req,reply)=>{
    try { return await browse(req.query.directory??root); }
    catch { return reply.code(400).send({error:"Diretório indisponível ou fora da raiz autorizada."}); }
  });
  app.put(path,options,async(req,reply)=>{
    if (running) return reply.code(409).send({error:"Backup em andamento."});
    const next={};
    for (const engine of engines) {
      const {frequency,time,directory,retentionDays,recipient="",armed=false}=req.body?.policies?.[engine]||{};
      try {
        if (!["disabled","daily","weekly"].includes(frequency) || typeof time!=="string" ||
            ((time || frequency!=="disabled") && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
            !Number.isInteger(retentionDays)||retentionDays<1||retentionDays>3650 ||
            typeof recipient!=="string" || typeof directory!=="string" || typeof armed!=="boolean" ||
            (armed && (mode!=="production" || !recipient || frequency==="disabled" || req.body.confirm!==true))) throw Error();
        if (directory || armed || recipient) await browse(directory);
        if (recipient) await checkRecipient(recipient);
        next[engine]={frequency,time,directory,retentionDays,recipient,armed};
      } catch { return reply.code(400).send({error:"Verifique diretório autorizado, chave pública age, horário, confirmação e retenção de "+engine+"."}); }
    }
    await saveAppSetting("backup_policies",next,req.analyticsSession.username);
    return {policies:next};
  });
  // One API per store. Claim the local calendar date before starting a scheduled job.
  async function launch(engine,policy,actor,slot=null) {
    if (running || mode!=="production") return false;
    running=engine;
    try {
      const key=stateKey(engine);
      const last=await getAppSetting(key);
      if (slot && last?.slot===slot) {running=null;return false;}
      const job={startedAt:new Date().toISOString(),actor,slot:slot||last?.slot||null};
      await saveAppSetting(key,{...job,state:"running"},actor);
      async function finish() {
        let result;
        try { result=await execute(engine,policy,mongo); }
        catch { result={state:"failed"}; }
        await saveAppSetting(key,{...job,...result,finishedAt:new Date().toISOString()},actor);
      }
      const task=finish().finally(()=>{running=null;});
      if (slot) await task;
      else task.catch(onError);
      return true;
    } catch (error) { running=null; throw error; }
  }
  const onError=()=>app.log.error("Falha ao registrar backup do Analytics");
  app.post(path+"/:engine/run",options,async(req,reply)=>{
    const engine=req.params.engine;
    if (mode!=="production") return reply.code(403).send({error:"Execução real bloqueada em QA."});
    if (!engines.includes(engine) || req.body?.confirm!==engine) return reply.code(400).send({error:"Confirme o banco."});
    const policy=(await policies())[engine];
    if (!policy?.recipient) return reply.code(400).send({error:"Salve o destino e a chave pública antes de executar."});
    if (running) return reply.code(409).send({error:"Backup em andamento."});
    await launch(engine,policy,req.analyticsSession.username);
    return reply.code(202).send({accepted:true});
  });
  if (mode==="production") app.addHook("onReady",async()=>{
    for (const engine of engines) {
      const key=stateKey(engine), last=await getAppSetting(key);
      if (last?.state==="running")
        await saveAppSetting(key,{...last,state:"interrupted",finishedAt:new Date().toISOString()},"scheduler");
    }
    let checking=false;
    timer=setInterval(async()=>{
      if (checking) return;
      checking=true;
      try {
        const plans=await policies();
        const {timezone}=await settings();
        const now=new Date();
        for (const engine of engines) {
          const slot=dueSlot(plans[engine],timezone,now);
          if (slot) await launch(engine,plans[engine],"scheduler",slot);
        }
      } catch { onError(); } finally { checking=false; }
    },30000);
    timer.unref();
  });
  app.addHook("onClose",async()=>clearInterval(timer));
}
