import {createHash} from "node:crypto";

const approvals = ["Homologado","Em homologação","Fora de padrão","Não homologado","Não classificado"];
const lives = ["Em linha","EOS","EOL","Fim de suporte","Desconhecido"];
const fields = ["manufacturer","productClass","oui","modelName","hardware"];
const kinds = ["models","groups","labels","overrides"];
const enumeration = {approvals,lives,fields};

export async function migrateCatalog(sql) {
  await sql.begin(async tx=>{
    await tx`CREATE TABLE IF NOT EXISTS equipment_changes (
      revision BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, entry_id TEXT NOT NULL,
      author TEXT NOT NULL, changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      previous JSONB, value JSONB, affected INTEGER NOT NULL CHECK (affected>=0)
    )`;
    await tx`CREATE INDEX IF NOT EXISTS equipment_latest ON equipment_changes(kind,entry_id,revision DESC)`;
    await tx`INSERT INTO app_migrations(migration_key) VALUES ('equipment-catalog-v1') ON CONFLICT DO NOTHING`;
  });
}

// The last event for an entry is its current value. A removal only appends an event.
export async function readCatalog(sql) {
  const entries = await sql`SELECT DISTINCT ON(kind,entry_id) revision::text AS seq,kind,value
    FROM equipment_changes ORDER BY kind,entry_id,revision DESC`;
  const state = {revision:0, models:[],groups:[],labels:[],overrides:[]};
  for (const entry of entries) {
    state.revision=Math.max(state.revision,Number(entry.seq));
    if (entry.value) state[entry.kind].push(entry.value);
  }
  return state;
}

const oui = value => value?.replace(/[:-]/g,"").toUpperCase();
const equal = (field,a,b) => field==="oui" ? oui(a)===oui(b) : a===b;
const matches = (rule,row) => fields.every(k=>!rule[k] || equal(k,rule[k],row[k]));
const overlaps = (a,b) => fields.every(k=>!a[k] || !b[k] || equal(k,a[k],b[k]));
export function classifier(state) {
  const byId = new Map(state.models.map(x=>[x.id,x]));
  const manual = new Map(state.overrides.map(x=>[x.id,x]));
  const names = Object.fromEntries(["groups","labels"].map(k=>[k,new Map(state[k].map(x=>[x.id,x.name]))]));
  const rules = new Map();
  for (const model of state.models) for (const rule of model.rules) {
    if (!rules.has(rule.manufacturer)) rules.set(rule.manufacturer,[]);
    rules.get(rule.manufacturer).push({rule,model});
  }
  return row=>{
    const own = manual.get(row.sn);
    const found = new Set();
    for (const {rule,model} of rules.get(row.manufacturer) || []) if (matches(rule,row)) found.add(model);
    const model = own?.modelId ? byId.get(own.modelId) : found.size===1 ? [...found][0] : null;
    const inherited = key => own?.[key] ?? model?.[key];
    const list = key => (inherited(key) || []).map(id=>names[key].get(id)).filter(Boolean);
    return { modelId:model?.id || "", manual:!!own, ambiguous:!own?.modelId && found.size>1,
      brand:model?.brand || "", commercialModel:model ? [model.brand,model.name,model.submodel].filter(Boolean).join(" · ") : "",
      platform:model?.platform || "", submodel:model?.submodel || "", approval:inherited("approval") || approvals.at(-1),
      life:inherited("life") || lives.at(-1), lifeDate:inherited("lifeDate") || "", lifeNotes:inherited("lifeNotes") || "",
      groups:list("groups"), labels:list("labels") };
  };
}

function requireInput(condition,message="Valor inválido no catálogo.",status=400) {
  if (!condition) throw Object.assign(new Error(message),{statusCode:status});
}
function text(value="",size=120) {
  requireInput(typeof value==="string" && value.length<=size && !/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(value));
  return value.trim();
}
function normalize(state,kind,id,value) {
  requireInput(value && typeof value==="object" && !Array.isArray(value));
  if (kind==="labels" || kind==="groups") {
    const name = text(value.name);
    requireInput(name && name.toLowerCase()!=="sem identificação" && !state[kind].some(x=>x.id!==id && x.name.toLowerCase()===name.toLowerCase()),"Nome vazio ou duplicado.");
    return {id,name};
  }
  const out={id,notes:text(value.notes,800)};
  for (const [key,options] of [["approval",approvals],["life",lives]]) {
    if (value[key]) {
      requireInput(options.includes(value[key]));
      out[key]=value[key];
    }
  }
  if (value.lifeDate) {
    const date=text(value.lifeDate,10);
    requireInput(/^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date),"Data inválida.");
    out.lifeDate=date;
  }
  if (value.lifeNotes) out.lifeNotes=text(value.lifeNotes,800);
  for (const key of ["groups","labels"]) if (value[key]!=null) {
    requireInput(Array.isArray(value[key]) && value[key].every(id=>state[key].some(x=>x.id===id)),"Grupo ou tag inexistente.");
    out[key]=[...new Set(value[key])];
  }
  if (kind==="overrides") {
    if (value.modelId) {
      requireInput(state.models.some(x=>x.id===value.modelId),"Modelo inexistente.");
      out.modelId=value.modelId;
    }
    return out;
  }
  for (const k of ["brand","name","platform","submodel"]) out[k]=text(value[k]);
  requireInput(out.name && out.brand,"Informe marca e modelo comercial.");
  requireInput(Array.isArray(value.rules) && value.rules.length<=100,"Lista de regras inválida.");
  out.rules=value.rules.map(item=>{
    const rule=Object.fromEntries(fields.map(k=>[k,text(item?.[k])]));
    requireInput(rule.manufacturer && (rule.productClass || rule.modelName || rule.hardware),"Informe fabricante e ao menos ProductClass, ModelName ou revisão.");
    requireInput(!rule.oui || /^[0-9A-F]{6}$/.test(oui(rule.oui)),"OUI inválido.");
    rule.evidence=text(item.evidence,500);
    requireInput(value.rules.length<2 || rule.evidence,"Registre a evidência de equivalência para cada identificação agrupada.");
    return rule;
  });
  return out;
}

export function planChange(state,input,rows) {
  const {kind,revision,remove=false}=input;
  requireInput(kinds.includes(kind) && typeof remove==="boolean");
  requireInput(state.revision===revision,"Catálogo alterado. Recarregue a página.",409);
  const id=text(input.id,250);
  requireInput(kind==="overrides" ? !!id : /^[a-zA-Z0-9_-]{8,80}$/.test(id));
  const previous=state[kind].find(x=>x.id===id) || null;
  requireInput(!remove || previous,"Registro inexistente.");
  if (kind==="overrides" && !remove) requireInput(rows.some(row=>row.sn===id),"Serial ausente ou duplicado.");
  if (kind==="models" && remove) requireInput(!state.overrides.some(x=>x.modelId===id),"Desvincule as classificações individuais antes de remover o modelo.");
  const value=remove ? null : normalize(state,kind,id,input.value);
  const changes=[{kind,id,previous,value}];
  if (remove && ["groups","labels"].includes(kind)) {
    for (const type of ["models","overrides"]) for (const entry of state[type]) if (entry[kind]?.includes(id))
      changes.push({kind:type,id:entry.id,previous:entry,value:{...entry,[kind]:entry[kind].filter(v=>v!==id)}});
  }
  const next={...state};
  for (const type of kinds) {
    const updates=new Map(changes.filter(c=>c.kind===type).map(c=>[c.id,c.value]));
    next[type]=state[type].filter(x=>!updates.has(x.id)).concat([...updates.values()].filter(Boolean));
  }
  const conflicts=[];
  const breakdown=(value?.rules || []).map((rule,i)=>{
    for (const m of state.models) if (m.id!==id && m.rules.some(other=>overlaps(rule,other)))
      conflicts.push(`Regra ${i+1} conflita com ${m.brand} ${m.name} ${m.submodel}`);
    return {rule:i+1,matched:0,assigned:0};
  });
  const before=classifier(state), after=classifier(next);
  const affected=[],matched=[];
  for (const row of rows) {
    const a=before(row), b=after(row);
    const linked = kind==="models" ? a.modelId===id || b.modelId===id :
      kind==="overrides" ? row.sn===id : a[kind].includes(previous?.name) || b[kind].includes(value?.name);
    if (linked || JSON.stringify(a)!==JSON.stringify(b)) affected.push([row.sn,row.deviceId]);
    value?.rules?.forEach((rule,i)=>{
      if (!matches(rule,row)) return;
      breakdown[i].matched++;
      if (b.modelId===id) breakdown[i].assigned++;
      matched.push([row.sn,row.deviceId,i,b.modelId]);
    });
  }
  const token=createHash("sha256").update(JSON.stringify([revision,kind,id,value,affected.sort(),matched.sort()])).digest("hex");
  return { changes, preview:{token,affected:affected.length,breakdown,conflicts,linkedEntries:changes.length-1} };
}

export async function applyChange(sql,input,rows,author) {
  requireInput(input.confirm===true && input.token,"Confirmação e prévia obrigatórias.");
  return sql.begin(async tx=>{
    await tx`LOCK TABLE equipment_changes IN SHARE ROW EXCLUSIVE MODE`;
    const {changes,preview}=planChange(await readCatalog(tx),input,rows);
    requireInput(input.token===preview.token,"Prévia alterada. Simule novamente.",409);
    requireInput(!preview.conflicts.length,"Resolva os conflitos antes de aplicar.",409);
    for (const c of changes) await tx`INSERT INTO equipment_changes(kind,entry_id,author,previous,value,affected)
      VALUES (${c.kind},${c.id},${author},${c.previous?tx.json(c.previous):null},${c.value?tx.json(c.value):null},${preview.affected})`;
    return {affected:preview.affected};
  });
}

export function registerCatalog(app,{sql,fleet,profile}) {
  const path="/analytics/api/equipment-catalog";
  const edit=async req=>req.analyticsSession.role==="admin" || (req.analyticsSession.role==="viewer" && await profile(req)==="redes");
  const authorize=async(req,reply)=>{
    if (!await edit(req) && (req.method!=="GET" || await profile(req)!=="gerencia"))
      return reply.code(403).send({error:"Acesso restrito ao catálogo."});
  };
  app.get(path,{preHandler:authorize},async req=>{
    const [state,rows]=await Promise.all([readCatalog(sql()),fleet()]);
    const classify=classifier(state);
    const search=String(req.query.search || "").trim().toLowerCase();
    const identities=new Map(), devices=[];
    for (const row of rows) {
      const technical=Object.fromEntries(fields.map(k=>[k,row[k]]));
      const key=JSON.stringify(technical);
      if (!identities.has(key)) identities.set(key,{...technical,count:0});
      identities.get(key).count++;
      if (devices.length<50 && row.sn.toLowerCase().includes(search)) devices.push({sn:row.sn,...technical,...classify(row)});
    }
    return {...state,...enumeration,canEdit:await edit(req),devices,identities:[...identities.values()].sort((a,b)=>b.count-a.count)};
  });
  app.get(path+"/history",{preHandler:authorize},async req=>{
    const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
    requireInput(Number.isSafeInteger(before) && before>0);
    return {items:await sql()`SELECT * FROM equipment_changes WHERE revision<${before} ORDER BY revision DESC LIMIT 50`};
  });
  app.post(path+"/preview",{preHandler:authorize},async req=>planChange(await readCatalog(sql()),req.body||{},await fleet(true)).preview);
  app.put(path,{preHandler:authorize},async req=>applyChange(sql(),req.body||{},await fleet(true),req.analyticsSession.username));
}
