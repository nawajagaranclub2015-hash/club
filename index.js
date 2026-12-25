const enc = new TextEncoder();
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8", ...headers}});
const cookie = (v) => `club_session=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`;
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
async function hashPassword(password, salt) {
 const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
 const bits = await crypto.subtle.deriveBits({name:"PBKDF2",salt:unb64(salt),iterations:210000,hash:"SHA-256"},key,256);
 return b64(bits);
}
const random = (n=24) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g,"");
async function body(req){ try{return await req.json()}catch{return {}} }
function sessionToken(req){return (req.headers.get("cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("club_session="))?.split("=")[1]}
async function admin(env,req){
 const token=sessionToken(req); if(!token) return null;
 const row=await env.DB.prepare("SELECT id,username FROM admins WHERE id=?").bind(Number(token.split(".")[0])).first();
 if(!row) return null;
 const expected=await hashPassword(token.split(".")[1]||"", token.split(".")[2]||"");
 const sess=await env.DB.prepare("SELECT value FROM settings WHERE key=?").bind("session:"+row.id).first();
 if(!sess || sess.value!==expected) return null;
 return row;
}
async function ensureDues(env){
 const now=new Date(), ym=now.toISOString().slice(0,7);
 const fee=Number((await env.DB.prepare("SELECT value FROM settings WHERE key='monthly_fee'").first())?.value||0);
 const late=Number((await env.DB.prepare("SELECT value FROM settings WHERE key='late_fee'").first())?.value||0);
 const members=await env.DB.prepare("SELECT id FROM members WHERE status='approved'").all();
 for(const m of members.results||[]){
  await env.DB.prepare("INSERT OR IGNORE INTO dues(member_id,period,amount,late_fee) VALUES(?,?,?,?)").bind(m.id,ym,fee,late).run();
 }
 // Apply late fee only after the 15th, without overwriting a waived fee or paid dues.
 if(now.getUTCDate()>15) await env.DB.prepare("UPDATE dues SET late_fee=? WHERE period=? AND status='unpaid' AND late_fee=0").bind(late,ym).run();
}
async function route(req,env){
 const url=new URL(req.url), p=url.pathname, method=req.method;
 if(p==="/api/setup" && method==="POST"){
  const b=await body(req);
  if(!env.SETUP_SECRET || b.setupSecret!==env.SETUP_SECRET) return json({error:"Setup secret ভুল"},403);
  const exists=await env.DB.prepare("SELECT id FROM admins LIMIT 1").first(); if(exists)return json({error:"Admin ইতিমধ্যে তৈরি হয়েছে"},409);
  if(!/^[a-zA-Z0-9_]{3,30}$/.test(b.username||"") || (b.password||"").length<12)return json({error:"Username দিন এবং অন্তত ১২ অক্ষরের password ব্যবহার করুন"},400);
  const salt=random(16), ph=await hashPassword(b.password,salt);
  await env.DB.prepare("INSERT INTO admins(username,password_hash,salt) VALUES(?,?,?)").bind(b.username,ph,salt).run();
  return json({ok:true,message:"Admin তৈরি হয়েছে"});
 }
 if(p==="/api/login" && method==="POST"){
  const b=await body(req), a=await env.DB.prepare("SELECT * FROM admins WHERE username=?").bind(b.username||"").first();
  if(!a || await hashPassword(b.password||"",a.salt)!==a.password_hash)return json({error:"লগইন তথ্য সঠিক নয়"},401);
  const secret=random(32), salt=random(16), proof=await hashPassword(secret,salt);
  await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)").bind("session:"+a.id,proof).run();
  return json({ok:true,username:a.username},200,{"set-cookie":cookie(`${a.id}.${secret}.${salt}`)});
 }
 if(p==="/api/logout" && method==="POST"){
  const a=await admin(env,req); if(a) await env.DB.prepare("DELETE FROM settings WHERE key=?").bind("session:"+a.id).run();
  return json({ok:true},200,{"set-cookie":"club_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"});
 }
 if(p==="/api/apply" && method==="POST"){
  const b=await body(req);
  if(!(b.full_name||"").trim() || !/^[0-9+()\-\s]{7,20}$/.test(b.phone||""))return json({error:"নাম ও সঠিক ফোন নম্বর দিন"},400);
  await env.DB.prepare("INSERT INTO members(full_name,phone,email,address) VALUES(?,?,?,?)").bind(b.full_name.trim(),b.phone.trim(),b.email||null,b.address||null).run();
  return json({ok:true,message:"আবেদন জমা হয়েছে। অ্যাডমিন যাচাই করবেন।"});
 }
 const a=await admin(env,req); if(!a)return json({error:"অনুমতি নেই। আবার লগইন করুন।"},401);
 await ensureDues(env);
 if(p==="/api/me") return json({ok:true,username:a.username});
 if(p==="/api/dashboard"){
  const [members,approved,pending,dues,inc,exp]=await Promise.all([
   env.DB.prepare("SELECT COUNT(*) n FROM members").first(),
   env.DB.prepare("SELECT COUNT(*) n FROM members WHERE status='approved'").first(),
   env.DB.prepare("SELECT COUNT(*) n FROM members WHERE status='pending'").first(),
   env.DB.prepare("SELECT COALESCE(SUM(amount+late_fee),0) n FROM dues WHERE status='unpaid'").first(),
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE kind='income'").first(),
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE kind='expense'").first()
  ]);
  return json({members:members.n,approved:approved.n,pending:pending.n,arrears:dues.n,income:inc.n,expense:exp.n,balance:inc.n-exp.n});
 }
 if(p==="/api/members"){
  const r=await env.DB.prepare("SELECT id,member_code,full_name,phone,email,address,status,applied_at FROM members ORDER BY id DESC").all(); return json(r.results);
 }
 if(p.startsWith("/api/members/") && p.endsWith("/approve") && method==="POST"){
  const id=Number(p.split("/")[3]); const code="CLB-"+String(id).padStart(5,"0");
  await env.DB.prepare("UPDATE members SET status='approved',member_code=?,approved_at=CURRENT_TIMESTAMP WHERE id=?").bind(code,id).run();
  return json({ok:true,member_code:code});
 }
 if(p.startsWith("/api/members/") && p.endsWith("/reject") && method==="POST"){
  const id=Number(p.split("/")[3]); await env.DB.prepare("UPDATE members SET status='rejected' WHERE id=?").bind(id).run(); return json({ok:true});
 }
 if(p==="/api/settings" && method==="GET"){
  const r=await env.DB.prepare("SELECT key,value FROM settings WHERE key IN ('club_name','monthly_fee','late_fee','due_day','currency')").all(); return json(Object.fromEntries(r.results.map(x=>[x.key,x.value])));
 }
 if(p==="/api/settings" && method==="POST"){
  const b=await body(req);
  for(const k of ["club_name","monthly_fee","late_fee","currency"]){
   if(b[k]!==undefined){if(k!=="club_name" && k!=="currency" && (!Number.isFinite(Number(b[k]))||Number(b[k])<0))return json({error:"টাকার মান সঠিক নয়"},400);
    await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)").bind(k,String(b[k])).run();}
  } return json({ok:true});
 }
 if(p==="/api/transactions" && method==="GET"){
  const r=await env.DB.prepare("SELECT * FROM transactions ORDER BY txn_date DESC,id DESC").all(); return json(r.results);
 }
 if(p==="/api/transactions" && method==="POST"){
  const b=await body(req);
  if(!["income","expense"].includes(b.kind)||!b.category||!Number.isInteger(Number(b.amount))||Number(b.amount)<=0||!/^\d{4}-\d{2}-\d{2}$/.test(b.txn_date||""))return json({error:"সব তথ্য সঠিকভাবে দিন"},400);
  await env.DB.prepare("INSERT INTO transactions(kind,category,description,amount,txn_date) VALUES(?,?,?,?,?)").bind(b.kind,b.category,b.description||"",Number(b.amount),b.txn_date).run(); return json({ok:true});
 }
 if(p==="/api/dues"){
  const r=await env.DB.prepare("SELECT d.*,m.full_name,m.member_code,m.phone FROM dues d JOIN members m ON m.id=d.member_id ORDER BY d.period DESC,m.full_name").all(); return json(r.results);
 }
 if(p==="/api/reports/members.csv"){
  const r=await env.DB.prepare("SELECT member_code,full_name,phone,email,address,status,applied_at FROM members ORDER BY full_name").all();
  const rows=[["Member ID","Name","Phone","Email","Address","Status","Applied"],...(r.results||[]).map(x=>[x.member_code,x.full_name,x.phone,x.email,x.address,x.status,x.applied_at])];
  return new Response(rows.map(row=>row.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(",")).join("\r\n"),{headers:{"content-type":"text/csv; charset=utf-8","content-disposition":"attachment; filename=members.csv"}});
 }
 if(p==="/api/reports/transactions.csv"){
  const r=await env.DB.prepare("SELECT txn_date,kind,category,description,amount FROM transactions ORDER BY txn_date").all();
  const rows=[["Date","Type","Category","Description","Amount"],...(r.results||[]).map(x=>[x.txn_date,x.kind,x.category,x.description,x.amount])];
  return new Response(rows.map(row=>row.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(",")).join("\r\n"),{headers:{"content-type":"text/csv; charset=utf-8","content-disposition":"attachment; filename=transactions.csv"}});
 }
 return json({error:"Not found"},404);
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname.startsWith("/api/")){
  try{return await route(req,env)}catch(e){return json({error:"Server error",detail:env.ENVIRONMENT==="development"?String(e):undefined},500)}
 }
 return env.ASSETS.fetch(req);
}};
