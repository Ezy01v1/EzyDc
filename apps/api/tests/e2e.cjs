// Run against a disposable/test database: pnpm test:e2e (API must be running).
const assert = require('node:assert/strict');
const fs = require('node:fs');
if (fs.existsSync('.env.e2e')) process.loadEnvFile('.env.e2e');
const { randomBytes } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { Permission: P } = require('@ezydc/shared');
if (!process.env.E2E_DATABASE_HOST || !process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).hostname !== process.env.E2E_DATABASE_HOST) throw new Error('E2E requiere DATABASE_URL y E2E_DATABASE_HOST explícitos de una base de pruebas aislada');
if (!process.env.E2E_API_URL) throw new Error('E2E_API_URL debe apuntar explícitamente a la API de pruebas');
const BASE = process.env.E2E_API_URL;
const suffix = randomBytes(6).toString('hex');
const password = `Test-${randomBytes(18).toString('base64url')}`;
const users = []; const servers = []; const dmIds = [];
const sockets = [];
const { createRequire } = require('node:module');
const webRequire = createRequire(require('node:path').resolve('../web/package.json'));
const { io } = webRequire('socket.io-client');
function event(socket, name, match = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(name, listener); reject(new Error(`Timed out waiting for ${name}`)); }, 8000);
    const listener = (payload) => { if (!match(payload)) return; clearTimeout(timer); socket.off(name, listener); resolve(payload); };
    socket.on(name, listener);
  });
}
async function connect(client) {
  const { token } = await client.call('/auth/socket-token');
  const socket = io(BASE.replace(/\/api\/?$/, ''), { transports: ['websocket'], auth: { token }, autoConnect: false });
  sockets.push(socket);
  const ready = event(socket, 'PRESENCE_UPDATE', (p) => p.userId === client.user.id && p.status === 'ONLINE');
  socket.connect(); await ready; return socket;
}
let checks = 0;
class Client {
  cookies = new Map();
  async call(path, method = 'GET', body, expected = 200) {
    const res = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', cookie: [...this.cookies].map(([k,v]) => `${k}=${v}`).join('; '), 'x-csrf-token': this.cookies.get('csrf_token') || '' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) });
    for (const value of res.headers.getSetCookie()) { const pair = value.split(';')[0]; const index = pair.indexOf('='); this.cookies.set(pair.slice(0,index), pair.slice(index+1)); }
    const text = await res.text(); let result; try { result = JSON.parse(text); } catch { result = text; }
    assert.equal(res.status, expected, `${method} ${path}: ${JSON.stringify(result)}`); checks++;
    return result;
  }
}
async function main() {
  const [a,b,c] = [new Client(),new Client(),new Client()];
  try {
    for (const [i,client] of [a,b,c].entries()) {
      await client.call('/health');
      const result = await client.call('/auth/register','POST',{ username:`e2e${i}${suffix}`, email:`e2e${i}${suffix}@example.test`, password, ...(process.env.E2E_REGISTRATION_CODE ? { code: process.env.E2E_REGISTRATION_CODE } : {}) },201);
      users.push(result.user.id); client.user = result.user;
    }
    await new Client().call('/auth/me','GET',undefined,401);
    await a.call('/users/me/channels','POST',{recipientIds:[b.user.id]},403);
    await a.call('/users/me/relationships','POST',{username:b.user.username},204);
    const incoming = await b.call('/users/me/relationships');
    assert.equal(incoming.find((r)=>r.target.id===a.user.id)?.type,'PENDING_INCOMING');
    await b.call(`/users/me/relationships/${a.user.id}`,'PUT',{action:'accept'},204);
    const dm = await a.call('/users/me/channels','POST',{recipientIds:[b.user.id]},201); dmIds.push(dm.id);
    await a.call(`/channels/${dm.id}/messages`,'POST',{content:'hello friend'},201);
    await b.call(`/users/me/relationships/${a.user.id}`,'PUT',{action:'block'},204);
    await a.call(`/channels/${dm.id}/messages`,'POST',{content:'blocked'},403);
    await a.call(`/voice/${dm.id}/token`,'POST',undefined,403);
    await c.call(`/voice/${dm.id}/token`,'POST',undefined,404);
    await b.call(`/users/me/relationships/${a.user.id}`,'PUT',{action:'remove'},204);
    const server = await a.call('/servers','POST',{name:`E2E ${suffix}`},201); servers.push(server.id);
    let detail = await a.call(`/servers/${server.id}`);
    const ch = detail.channels.find((ch)=>ch.type==='TEXT'); assert.ok(ch);
    const invite = await a.call(`/servers/${server.id}/invites`,'POST',{ channelId: ch.id },201);
    await b.call(`/servers/${server.id}/overview`,'GET',undefined,404);
    assert.equal((await b.call(`/invites/${invite.code}`,'POST',{},201)).destinationId, ch.id);
    await c.call(`/invites/${invite.code}`,'POST',{},201);
    const message = await a.call(`/channels/${ch.id}/messages`,'POST',{content:`hello <@${b.user.id}>`},201);
    const thread = await a.call(`/channels/${ch.id}/threads`,'POST',{messageId:message.id,name:'Discussion'},201);
    const same = await b.call(`/channels/${ch.id}/threads`,'POST',{messageId:message.id,name:'Duplicate'},201); assert.equal(same.id,thread.id);
    const socket = await connect(b);
    for (const [slot,channelId] of [['main',ch.id],['thread',thread.id]]) {
      const ack = await socket.timeout(8000).emitWithAck('channel:subscribe',{slot,channelId}); assert.equal(ack.ok,true);
    }
    const mainMessage = event(socket,'MESSAGE_CREATE',(m)=>m.channelId===ch.id);
    await a.call(`/channels/${ch.id}/messages`,'POST',{content:'Main channel remains subscribed'},201); await mainMessage;
    const threadMessage = event(socket,'MESSAGE_CREATE',(m)=>m.channelId===thread.id);
    await a.call(`/channels/${thread.id}/messages`,'POST',{content:'Thread receives realtime messages'},201); await threadMessage;
    // Llamadas directas (necesita LiveKit configurado en la API): cancelar, rechazar y contestar.
    if (process.env.E2E_VOICE) {
      await c.call(`/calls/${dm.id}`,'POST',{},404);
      const ring = () => event(socket,'CALL_RING',(p)=>p.channelId===dm.id);
      const ended = (reason) => event(socket,'CALL_END',(p)=>p.channelId===dm.id&&p.reason===reason);
      let rings = ring(); let call = await a.call(`/calls/${dm.id}`,'POST',{}); assert.equal(call.state,'ringing');
      const heard = await rings; assert.equal(heard.from.id,a.user.id); assert.equal(heard.from.email,undefined);
      assert.equal((await b.call('/calls/current')).call.id,call.id); assert.equal((await a.call('/calls/current')).call,null);
      let over = ended('missed'); let missed = event(socket,'NOTICE',(n)=>n.channelId===dm.id);
      await a.call(`/calls/${dm.id}/end`,'POST',{id:call.id},204); await over; assert.equal((await missed).body,'Llamada perdida');
      const entry = (await b.call(`/channels/${dm.id}/messages`)).at(-1); assert.equal(entry.type,'CALL'); assert.equal(entry.author.id,a.user.id);
      await a.call(`/channels/${dm.id}/messages/${entry.id}`,'PATCH',{content:'otro'},400);
      call = await a.call(`/calls/${dm.id}`,'POST',{}); await b.call(`/calls/${dm.id}/end`,'POST',{id:call.id},204);
      assert.equal((await b.call('/users/me/read-states')).readStates.find((r)=>r.channelId===dm.id).mentionCount,0);
      call = await a.call(`/calls/${dm.id}`,'POST',{}); over = ended('accepted');
      await b.call(`/calls/${dm.id}/accept`,'POST',{id:call.id},204); await over;
      await b.call(`/calls/${dm.id}/accept`,'POST',{id:call.id},404);
      assert.ok((await b.call(`/voice/${dm.id}/token`,'POST',undefined,201)).canSpeak);
      const song = event(socket,'MUSIC_UPDATE',(m)=>m.channelId===dm.id);
      await a.call(`/voice/${dm.id}/music`,'POST',{action:'add',url:'https://youtu.be/jNQXAC9IVRw'}); await song;
      await a.call(`/voice/${dm.id}/music`,'POST',{action:'stop'});
    }
    // Avisos fuera de la ventana y solicitudes de amistad en vivo.
    const notice = event(socket,'NOTICE',(n)=>n.channelId===ch.id);
    const ping = await a.call(`/channels/${ch.id}/messages`,'POST',{content:`ping <@${b.user.id}>`},201);
    const { title, body, url } = await notice; assert.match(title,new RegExp(a.user.username)); assert.equal(body,`ping @${b.user.username}`); assert.equal(url,`/channels/${server.id}/${ch.id}?at=${ping.id}`);
    const asked = event(socket,'RELATIONSHIP_UPDATE',(p)=>p.user.id===c.user.id&&p.type==='PENDING_INCOMING');
    await c.call('/users/me/relationships','POST',{username:b.user.username},204);
    assert.equal((await asked).user.email,undefined);
    const withdrawn = event(socket,'RELATIONSHIP_UPDATE',(p)=>p.user.id===c.user.id&&p.type===null);
    await c.call(`/users/me/relationships/${b.user.id}`,'PUT',{action:'remove'},204); await withdrawn;
    const presence = event(socket,'PRESENCE_UPDATE',(p)=>p.userId===b.user.id&&p.status==='IDLE');
    await b.call('/users/me','PATCH',{status:'IDLE'}); await presence;
    await b.call(`/channels/${thread.id}/messages`,'POST',{content:'In the thread'},201);
    await b.call(`/threads/${thread.id}`,'PATCH',{archived:true},403);
    await a.call(`/threads/${thread.id}`,'PATCH',{archived:true});
    await b.call(`/channels/${thread.id}/messages`,'POST',{content:'Archived'},400);
    await a.call(`/threads/${thread.id}`,'PATCH',{archived:false});
    await b.call(`/channels/${thread.id}/messages`,'POST',{content:'Reopened'},201);
    await a.call(`/channels/${ch.id}/overwrites/${server.id}`,'PUT',{type:'ROLE',allow:'0',deny:P.VIEW_CHANNEL.toString()});
    await b.call(`/threads/${thread.id}`,'GET',undefined,404);
    await b.call(`/channels/${thread.id}/messages`,'GET',undefined,404);
    await a.call(`/channels/${ch.id}/overwrites/${server.id}`,'DELETE',undefined,204);
    await b.call(`/channels/${ch.id}/messages/${message.id}/reactions/${encodeURIComponent('👍')}/@me`,'PUT',undefined,204);
    const reactors = await a.call(`/channels/${ch.id}/messages/${message.id}/reactions/${encodeURIComponent('👍')}`);
    assert.equal(reactors.items[0].id,b.user.id);
    assert.ok((await b.call('/users/me/mentions')).items.some((x)=>x.message.id===message.id));
    await a.call(`/channels/${ch.id}/messages/${message.id}`,'PATCH',{content:'edited'});
    await b.call(`/channels/${ch.id}/messages/${message.id}`,'PATCH',{content:'stolen'},403);
    const category = await a.call(`/servers/${server.id}/channels`,'POST',{type:'CATEGORY',name:'Private'},201);
    const privateCh = await a.call(`/servers/${server.id}/channels`,'POST',{type:'TEXT',name:'private',parentId:category.id},201);
    await a.call(`/channels/${category.id}/overwrites/${server.id}`,'PUT',{type:'ROLE',allow:'0',deny:P.VIEW_CHANNEL.toString()});
    await a.call(`/channels/${privateCh.id}/sync-permissions`,'POST',{},204);
    await b.call(`/channels/${privateCh.id}/messages`,'GET',undefined,404);
    // Vistas de resumen: nada de un canal privado se filtra a quien no puede verlo.
    const secret = await a.call(`/channels/${privateCh.id}/messages`,'POST',{content:'solo para el equipo'},201);
    const secretThread = await a.call(`/channels/${privateCh.id}/threads`,'POST',{messageId:secret.id,name:'Reservado'},201);
    await a.call(`/channels/${secretThread.id}/messages`,'POST',{content:'respuesta reservada'},201);
    const secretRoom = await a.call(`/servers/${server.id}/channels`,'POST',{type:'VOICE',name:'sala-reservada',parentId:category.id},201);
    await a.call(`/channels/${secretRoom.id}/sync-permissions`,'POST',{},204);
    for (const path of ['/users/me/inbox',`/servers/${server.id}/overview`,'/voice/rooms']) {
      const seen = JSON.stringify(await b.call(path));
      for (const hidden of ['solo para el equipo','respuesta reservada','Reservado','sala-reservada']) assert.ok(!seen.includes(hidden),`${path} filtra "${hidden}"`);
    }
    const mine = await a.call(`/servers/${server.id}/overview`);
    assert.equal(mine.memberCount,3); assert.equal(mine.previews[privateCh.id].text,'solo para el equipo');
    assert.ok(JSON.stringify(await a.call('/voice/rooms')).includes('sala-reservada'));
    assert.ok((await b.call('/users/me/inbox')).length>0);
    assert.deepEqual((await b.call(`/users/${a.user.id}/mutual-servers`)).map((s)=>s.id),[server.id]);
    // Moderación, reglas de mensajes y búsqueda.
    const mod = await a.call(`/servers/${server.id}/channels`,'POST',{type:'TEXT',name:'moderado'},201);
    const say = (who,content,status=201) => who.call(`/channels/${mod.id}/messages`,'POST',{content},status);
    await c.call(`/servers/${server.id}/members/${b.user.id}/kick`,'POST',{},403);
    await c.call(`/servers/${server.id}/audit-log`,'GET',undefined,403);
    await c.call(`/servers/${server.id}/bans`,'GET',undefined,403);
    await a.call(`/servers/${server.id}/members/${a.user.id}/kick`,'POST',{},400);
    const word = await a.call(`/servers/${server.id}/word-filters`,'POST',{pattern:'Prohibída'},201);
    await say(c,'esto es PROHIBIDA!',400);
    const ok = await say(c,'La reunión de MAÑANA es prohibidamente larga');
    await c.call(`/channels/${mod.id}/messages/${ok.id}`,'PATCH',{content:'prohibida'},400);
    await a.call(`/servers/${server.id}/word-filters/${word.id}`,'DELETE',undefined,204);
    const found = async (who,q) => (await who.call(`/search/messages?q=${encodeURIComponent(q)}`)).items;
    assert.equal((await found(c,'reunion manan'))[0].message.id,ok.id);
    assert.equal((await found(c,"'; & | ! <-> :*")).length,0);
    assert.equal((await found(b,'solo equipo')).length,0,'la búsqueda filtra un canal privado');
    assert.equal((await found(a,'solo equipo')).length,1);
    const filtered = await c.call(`/search/messages?q=reunion&channelId=${mod.id}&authorId=${c.user.id}`);
    assert.deepEqual(filtered.items.map((item)=>item.message.id),[ok.id]);
    assert.equal((await c.call(`/search/messages?q=reunion&fromDate=2000-01-01&toDate=2000-01-02`)).items.length,0);
    assert.ok((await c.call(`/channels/${mod.id}/messages?around=${ok.id}`)).some((m)=>m.id===ok.id));
    await c.call(`/channels/${mod.id}/messages?around=${secret.id}`,'GET',undefined,404);
    await b.call(`/channels/${privateCh.id}/messages?around=${secret.id}`,'GET',undefined,404);
    await c.call(`/channels/${mod.id}/messages/${ok.id}/pin`,'PUT',{pinned:true},403);
    await a.call(`/channels/${mod.id}/messages/${ok.id}/pin`,'PUT',{pinned:true},204);
    assert.equal((await b.call(`/channels/${mod.id}/pins`))[0].id,ok.id);
    await a.call(`/channels/${mod.id}/messages/${ok.id}/pin`,'PUT',{pinned:false},204);
    assert.deepEqual(await b.call(`/channels/${mod.id}/pins`),[]);
    await b.call(`/users/me/saved-messages/${secret.id}`,'PUT',undefined,404);
    await b.call(`/users/me/saved-messages/${ok.id}`,'PUT',undefined,204);
    assert.equal((await b.call('/users/me/saved-messages'))[0].id,ok.id);
    assert.deepEqual(await a.call('/users/me/saved-messages'),[]);
    await b.call(`/users/me/saved-messages/${ok.id}`,'DELETE',undefined,204);
    await b.call(`/channels/${mod.id}/messages/${ok.id}/report`,'POST',{reason:'Prueba de reporte'},204);
    await b.call(`/channels/${mod.id}/messages/${ok.id}/report`,'POST',{reason:'Reintento'},204);
    assert.deepEqual(await c.call(`/servers/${server.id}/message-reports`),[]);
    const reports = await a.call(`/servers/${server.id}/message-reports`);
    assert.equal(reports.length,1); assert.equal(reports[0].reason,'Prueba de reporte');
    await c.call(`/servers/${server.id}/message-reports/${reports[0].id}/resolve`,'PUT',undefined,403);
    await a.call(`/servers/${server.id}/message-reports/${reports[0].id}/resolve`,'PUT',undefined,204);
    assert.deepEqual(await a.call(`/servers/${server.id}/message-reports`),[]);

    await a.call(`/channels/${mod.id}`,'PATCH',{slowmodeSeconds:60});
    await say(c,'primero'); await say(c,'segundo',429); await say(a,'quien modera no espera');
    await a.call(`/channels/${mod.id}`,'PATCH',{slowmodeSeconds:0});
    await a.call(`/servers/${server.id}/members/${c.user.id}/timeout`,'PUT',{seconds:600,reason:'prueba'},204);
    await say(c,'aislado',403); await c.call(`/channels/${mod.id}/messages`);
    assert.ok((await a.call(`/servers/${server.id}/members`)).items.find((m)=>m.user.id===c.user.id).timeoutUntil);
    await a.call(`/servers/${server.id}/members/${c.user.id}/timeout`,'PUT',{seconds:0},204);
    await say(c,'de vuelta');
    await a.call(`/servers/${server.id}`,'PATCH',{description:'Nuestra casa'},204);
    await c.call(`/servers/${server.id}`,'PATCH',{description:'x'},403);
    assert.equal((await c.call(`/servers/${server.id}`)).description,'Nuestra casa');
    const inviteFor = async () => (await a.call(`/servers/${server.id}/invites`,'POST',{},201)).code;
    await a.call(`/servers/${server.id}/members/${c.user.id}/kick`,'POST',{},204);
    await c.call(`/channels/${mod.id}/messages`,'GET',undefined,404);
    await c.call(`/invites/${await inviteFor()}`,'POST',{},201);
    await a.call(`/servers/${server.id}/bans/${c.user.id}`,'PUT',{reason:'prueba'},204);
    await c.call(`/invites/${await inviteFor()}`,'POST',{},403);
    assert.equal((await a.call(`/servers/${server.id}/bans`)).length,1);
    await a.call(`/servers/${server.id}/bans/${c.user.id}`,'DELETE',undefined,204);
    await c.call(`/invites/${await inviteFor()}`,'POST',{},201);
    assert.ok((await a.call(`/servers/${server.id}/audit-log`)).some((x)=>x.action==='MEMBER_BAN'&&x.target.id===c.user.id&&x.reason==='prueba'));
    // Música: cualquiera con voz puede controlarla; un canal privado sigue oculto.
    const roomV = await a.call(`/servers/${server.id}/channels`,'POST',{type:'VOICE',name:'musica'},201);
    assert.equal((await c.call(`/voice/${roomV.id}/music`)).current,null);
    await c.call(`/voice/${roomV.id}/music`,'POST',{action:'add',url:'https://example.com/a.mp3'},400);
    await c.call(`/voice/${secretRoom.id}/music`,'GET',undefined,404);
    // Chat de la sala: se escribe, se busca y cuenta como sin leer; el de una sala privada sigue oculto.
    const roomWord = `sala${suffix}`;
    const roomMessage = await a.call(`/channels/${roomV.id}/messages`,'POST',{content:roomWord},201);
    assert.ok((await c.call(`/channels/${roomV.id}/messages`)).some((m)=>m.id===roomMessage.id));
    assert.equal((await c.call(`/search/messages?q=${roomWord}`)).items[0].message.id,roomMessage.id);
    assert.equal((await c.call('/servers')).find((s)=>s.id===server.id).unread,true);
    await c.call(`/channels/${secretRoom.id}/messages`,'POST',{content:'no'},404);
    // Recuperar contraseña: no revela cuentas y rechaza enlaces falsos.
    await new Client().call('/auth/forgot','POST',{email:`nadie${suffix}@example.test`},204);
    await new Client().call('/auth/reset','POST',{token:'x'.repeat(40),password:'nuevaclave123'},400);
    const role = await a.call(`/servers/${server.id}/roles`,'POST',{name:'reader',permissions:'0'},201);
    await a.call(`/channels/${privateCh.id}/overwrites/${role.id}`,'PUT',{type:'ROLE',allow:P.VIEW_CHANNEL.toString(),deny:'0'});
    await a.call(`/servers/${server.id}/members/${b.user.id}/roles/${role.id}`,'PUT');
    await b.call(`/channels/${privateCh.id}/messages`);
    await b.call(`/servers/${server.id}/roles/${role.id}`,'PATCH',{permissions:P.ADMINISTRATOR.toString()},403);
    const group = await a.call('/users/me/channels','POST',{recipientIds:[b.user.id,c.user.id],name:'Group'},201); dmIds.push(group.id);
    await b.call(`/channels/${group.id}/group`,'PATCH',{name:'Renamed'},204);
    assert.equal((await a.call('/users/me/channels')).find((d)=>d.id===group.id).name,'Renamed');
    const other = new Client(); await other.call('/health');
    await other.call('/auth/login','POST',{email:`e2e0${suffix}@example.test`,password});
    const sessions = await a.call('/auth/sessions'); assert.equal(sessions.length,2);
    await a.call('/auth/sessions/revoke-others','POST',{},204);
    await other.call('/auth/me','GET',undefined,401);
    await a.call('/auth/password','POST',{password,newPassword:password+'new'},204);
    const login = new Client(); await login.call('/health'); await login.call('/auth/login','POST',{email:`e2e0${suffix}@example.test`,password},401);
    await login.call('/auth/login','POST',{email:`e2e0${suffix}@example.test`,password:password+'new'});
    const setup = await a.call('/auth/2fa/setup','POST',{password:password+'new'},201);
    const { hotp, base32Decode, currentStep } = require('../dist/auth/totp');
    const backup = await a.call('/auth/2fa/enable','POST',{code:hotp(base32Decode(setup.secret),currentStep()),revokeOtherSessions:true});
    await login.call('/auth/me','GET',undefined,401);
    const mfa = new Client(); await mfa.call('/health');
    const ticket = await mfa.call('/auth/login','POST',{email:`e2e0${suffix}@example.test`,password:password+'new'});
    assert.equal(ticket.mfaRequired,true);
    await mfa.call('/auth/me','GET',undefined,401);
    await mfa.call('/auth/login/2fa','POST',{ticket:ticket.ticket,code:backup.codes[0]});
    await mfa.call('/auth/login/2fa','POST',{ticket:ticket.ticket,code:backup.codes[0]},401);
    await a.call('/auth/2fa/disable','POST',{password:password+'new',code:backup.codes[1]},204);
    await login.call('/auth/login','POST',{email:`e2e0${suffix}@example.test`,password:password+'new'});
    await login.call('/auth/logout','POST',{},204);
    await login.call('/auth/me','GET',undefined,401);
    console.log(`E2E: ${checks} HTTP checks passed (auth, messages, permissions, friends, blocks, groups, sessions).`);
  } finally {
    for (const socket of sockets) socket.disconnect();
    try { process.loadEnvFile(); } catch {}
    const prisma = new PrismaClient();
    try {
      await prisma.server.deleteMany({where:{id:{in:servers},ownerId:{in:users}}});
      await prisma.channel.deleteMany({where:{id:{in:dmIds},type:{in:['DM','GROUP_DM']},participants:{every:{userId:{in:users}}}}});
      await prisma.user.deleteMany({where:{id:{in:users},email:{endsWith:`${suffix}@example.test`}}});
    } finally { await prisma.$disconnect(); }
  }
}
main().catch((e)=>{console.error(e.message);process.exitCode=1;});
