import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdtemp,readFile,rm,symlink,utimes,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {Readable,Writable} from "node:stream";
import {readFileSync} from "node:fs";
import {browse,dueSlot,execute,packageDump,prune} from "../src/backups.mjs";

test("Agendamentos exigem ativação e seguem o dia local",()=>{
  const policy={frequency:"weekly",time:"23:15"};
  const date=new Date("2026-12-28T02:15:00Z"),zone="America/Sao_Paulo";
  assert.equal(dueSlot(policy,zone,date),null);
  policy.armed=true;
  assert.equal(dueSlot(policy,zone,date),"2026-12-27");
  assert.equal(dueSlot(policy,"UTC",date),null);
  const monday=new Date("2026-12-29T02:15:00Z");
  assert.equal(dueSlot(policy,zone,monday),null);
  assert.equal(dueSlot({...policy,frequency:"daily"},zone,monday),"2026-12-28");
});

test("Navegação e retenção isolam raiz, links, arquivos externos e banco",async t=>{
  const base=await mkdtemp("/tmp/ga-test-");
  t.after(()=>rm(base,{recursive:true,force:true}));
  const name=engine=>`ga-${engine}-${Date.now()}-${randomUUID()}.tar.gz.age`;
  const current=name("postgresql"),old=name("postgresql"),other=name("mongodb");
  for(const file of [current,old,other,"externo.tar.gz.age"]){
    const path=join(base,file);
    await writeFile(path,"teste");
    await utimes(path,1,1);
  }
  await symlink("/tmp",join(base,"link"));
  for(const path of [base+"/link",base+"/..","/etc",base+"-other"])await assert.rejects(browse(path,base));
  assert.deepEqual((await browse(base,base)).folders,[]);
  await assert.rejects(prune("postgresql",base,1,name("postgresql"),base));
  await prune("postgresql",base,1,current,base);
  assert.deepEqual((await browse(base,base)).files.map(f=>f.name).sort(),[other,current,"externo.tar.gz.age"].sort());
});

test("Arquivo sintético tar.gz.age recuperável apenas com a chave correspondente",async t=>{
  const base=await mkdtemp("/tmp/ga-test-");
  t.after(()=>rm(base,{recursive:true,force:true}));
  const key=join(base,"identity"),file=join(base,"test.tar.gz.age");
  const run=(cmd,args,input)=>execFileSync(cmd,args,{input,stdio:["pipe","pipe","pipe"]});
  run("age-keygen",["-o",key]);
  const recipient=run("age-keygen",["-y",key]).toString().trim();
  const data="fixture "+randomUUID();
  await writeFile(join(base,"sample"),data);
  await packageDump(base,"sample",recipient,file);
  assert.equal((await readFile(file)).includes(data),false);
  run("age-keygen",["-o",key+"2"]);
  assert.throws(()=>run("age",["-d","-i",key+"2",file]));
  const archive=run("age",["-d","-i",key,file]);
  assert.equal(run("tar",["-tzf","-"],archive).toString().trim(),"sample");
  assert.equal(run("tar",["-xOzf","-"],archive).toString(),data);
});

test("Adaptadores com saídas simuladas publicam apenas arquivos completos",async t=>{
  const directory=await mkdtemp("/tmp/ga-test-");
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const key=join(directory,".identity");
  const run=(cmd,args)=>execFileSync(cmd,args,{stdio:["ignore","pipe","pipe"]});
  run("age-keygen",["-o",key]);
  const recipient=run("age-keygen",["-y",key]).toString().trim();
  const policy={directory,recipient,retentionDays:3};
  const mongo=()=>({uri:"mongodb://qa:fixture@invalid/qa",database:"qa"});
  const previous=process.env.ANALYTICS_HISTORY_URL;
  process.env.ANALYTICS_HISTORY_URL="postgres://qa:fixture@invalid/qa";
  t.after(()=>{if(previous)process.env.ANALYTICS_HISTORY_URL=previous;else delete process.env.ANALYTICS_HISTORY_URL;});
  let fail=false;
  function fake(program,args,env,fds){
    assert.ok(!args.join(" ").includes("fixture"));
    if (program==="pg_dump") assert.equal(env.PGPASSWORD,"fixture");
    else {
      assert.equal(program,"mongodump");
      assert.ok(args.includes("--config=/proc/self/fd/3"));
      assert.match(readFileSync("/proc/self/fd/"+fds[0],"utf8"),/uri: .*fixture/);
    }
    return {proc:{exitCode:0,stdin:new Writable(),stdout:Readable.from([Buffer.from("fixture "+program)])},
      done:fail?Promise.reject(Error("simulado")):Promise.resolve()};
  }
  for (const engine of ["postgresql","mongodb"]) {
    const result=await execute(engine,policy,mongo,fake,directory);
    assert.equal(result.state,"complete");
    assert.ok(result.name.startsWith("ga-"+engine+"-"));
    assert.ok(result.name.endsWith(".tar.gz.age"));
  }
  run("age-keygen",["-pq=false","-o",key+"classic"]);
  policy.recipient=run("age-keygen",["-y",key+"classic"]).toString().trim();
  fail=true;
  await assert.rejects(execute("mongodb",policy,mongo,fake,directory),/simulado/);
  assert.equal((await browse(directory,directory)).files.length,2);
});
