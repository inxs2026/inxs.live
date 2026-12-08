const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../api/site.js');
let server, upstream, base, cookie;
const password = 'Fixture password with spaces';
before(async () => {
  const salt = crypto.randomBytes(16);
  process.env.DASHBOARD_PASSWORD_HASH = salt.toString('hex') + ':' + crypto.pbkdf2Sync(password, salt, 210000, 32, 'sha256').toString('hex');
  process.env.DASHBOARD_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.DASHBOARD_ORIGIN_TOKEN = crypto.randomBytes(32).toString('hex');
  upstream = http.createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + process.env.DASHBOARD_ORIGIN_TOKEN);
    res.setHeader('Content-Type', 'application/json');
    let body='';for await(const chunk of req)body+=chunk.toString();
    res.end(JSON.stringify({ path: req.url, status: 'ok', ...(req.method==='POST'?{method:req.method,body}:{}) }));
  });
  await new Promise(r => upstream.listen(0, '127.0.0.1', r));
  process.env.DASHBOARD_ORIGIN = 'http://127.0.0.1:' + upstream.address().port;
  server = http.createServer((req, res) => handler(req, res).catch(err => { res.statusCode = 500; res.end(String(err)); }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { await Promise.all([new Promise(r => server.close(r)), new Promise(r => upstream.close(r))]); });
const request = (route, options = {}) => fetch(base + route, { redirect: 'manual', ...options });
const login = (password, next = '/') => request('/login', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password, next }).toString() });
test('pages, tools, scripts, and reports are protected before sign-in', async () => {
  for (const route of ['/', '/tools', '/invoice', '/leasecreate/js/app.js', '/index.html', '/app.js', '/cameras', '/sports']) {
    const res = await request(route); assert.equal(res.status, 303); assert.match(res.headers.get('location'), /^\/login/);
    assert.match(res.headers.get('cache-control'), /no-store/);
  }
  for (const route of ['/api/jobs', '/api/cameras', '/api/sports-scores', '/api/sports-standings', '/camera-stream/1/index.m3u8', '/camera-stream/1/segment_123.ts', '/stock-document?report=private.pdf']) assert.equal((await request(route)).status, 401);
});
test('wrong passwords and cross-origin sign-ins fail', async () => {
  assert.equal((await login('incorrect')).status, 401);
  const res = await request('/login', { method: 'POST', headers: { Origin: 'https://other.example' }, body: 'password=x' });
  assert.equal(res.status, 403);
});
test('spaces in the password work and session cookie is secure', async () => {
  const res = await login(password, '/tools'); assert.equal(res.status, 303); assert.equal(res.headers.get('location'), '/tools');
  const set = res.headers.get('set-cookie');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(set.includes(flag));
  cookie = set.split(';')[0];
});
test('dashboard and every existing tool page serve after sign-in', async () => {
  for (const route of ['/', '/dashboard', '/briefing', '/stocks', '/woodbine', '/woodbine-stats', '/dashboard#health-backups', '/cameras', '/sports', '/sports/nhl', '/sports/mlb', '/sports/nfl', '/tools', '/invoice', '/mortgage', '/leasescan', '/leasecreate/', '/leasecreate/js/app.js']) {
    const res = await request(route, { headers: { Cookie: cookie } }); assert.equal(res.status, 200, route);
  }
  const html = await (await request('/', { headers: { Cookie: cookie } })).text();
  assert.ok(html.includes('href="/tools"'));
});
test('authenticated API forwards only fixed origin with server-side token and original query', async () => {
  const res = await request('/api/racing?date=2026-10-05', { headers: { Cookie: cookie } });
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { path: '/api/racing?date=2026-10-05', status: 'ok' });
  assert.equal((await request('/api/unknown', { headers: { Cookie: cookie } })).status, 404);
});
test('browser ES modules are served byte-for-byte without server transpilation', async () => {
  for (const route of ['/leasescan/js/ai.js', '/leasecreate/js/app.js', '/leasecreate/js/provinces/ontario.js']) {
    const res = await request(route, { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), fs.readFileSync(path.join(__dirname, '..', 'web', route), 'utf8'));
  }
});
test('source, credentials, encoded traversal, and tampered sessions are inaccessible', async () => {
  for (const route of ['/api/site.js', '/.vercel/project.json', '/package.json', '/deploy/dashboard_bridge.py', '/apps/video-downloader/app.py', '/%2e%2e%2fpackage.json']) {
    assert.ok([400, 404].includes((await request(route, { headers: { Cookie: cookie } })).status), route);
  }
  assert.equal((await request('/', { headers: { Cookie: cookie + 'x' } })).status, 303);
});
test('open redirects are rejected and logout clears the cookie', async () => {
  assert.equal((await login(password, '//evil.example')).headers.get('location'), '/');
  assert.equal((await login(password, '/\\evil.example')).headers.get('location'), '/');
  const res = await request('/logout', { method: 'POST', headers: { Origin: base, Cookie: cookie } });
  assert.equal(res.status, 303); assert.match(res.headers.get('set-cookie'), /Max-Age=0/);
});
test('missing authentication configuration fails closed', async () => {
  const secret = process.env.DASHBOARD_SESSION_SECRET; delete process.env.DASHBOARD_SESSION_SECRET;
  assert.equal((await request('/', { headers: { Cookie: cookie } })).status, 503);
  process.env.DASHBOARD_SESSION_SECRET = secret;
});

test('acknowledgement writes require session and same origin and forward only to the fixed origin',async()=>{const route='/api/acknowledgements',body=new URLSearchParams({key:'fixture-job|2026-10-04|error'}).toString();assert.equal((await request(route,{method:'POST',body,headers:{Origin:base}})).status,401);const fresh=await login(password);const auth=fresh.headers.get('set-cookie').split(';')[0];assert.equal((await request(route,{method:'POST',body,headers:{Cookie:auth,Origin:'https://other.example'}})).status,403);assert.equal((await request(route,{method:'POST',body:'key=',headers:{Cookie:auth,Origin:base}})).status,400);const res=await request(route,{method:'POST',body,headers:{Cookie:auth,Origin:base,'Content-Type':'application/x-www-form-urlencoded'}});assert.equal(res.status,200);const d=await res.json();assert.equal(d.method,'POST');assert.equal(d.path,route);assert.equal(d.body,body);assert.equal((await request('/api/jobs',{method:'POST',headers:{Cookie:auth,Origin:base}})).status,405);});

test('camera reads use the authenticated fixed bridge and reject arbitrary stream paths',async()=>{
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 for(const route of ['/api/cameras?channels=1,2,3,4,5,6','/camera-stream/1/index.m3u8','/camera-stream/6/segment_123.ts']){
  const res=await request(route,{headers:{Cookie:auth}});assert.equal(res.status,200);assert.equal((await res.json()).path,route);assert.match(res.headers.get('cache-control'),/no-store/);
 }
 for(const route of ['/camera-stream/7/index.m3u8','/camera-stream/1/private.json','/camera-stream/1/config.env','/cameras.json'])assert.equal((await request(route,{headers:{Cookie:auth}})).status,404);
 assert.equal((await request('/api/cameras',{method:'POST',headers:{Cookie:auth}})).status,405);
});

test('Sports is directly after briefing and scoreboard has moved off the briefing',async()=>{
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 for(const route of ['/','/sports','/stocks','/dashboard#health-backups','/cameras','/tools']){
  const html=await(await request(route,{headers:{Cookie:auth}})).text();assert.match(html,/aria-label="Daily briefing"[^]*?<\/a>\s*<a[^>]+href="\/sports"/);
  if(route==='/')assert.doesNotMatch(html,/id="scores"|On the scoreboard/);
  if(route==='/sports')for(const id of ['sports-today','sports-yesterday','sports-tomorrow','sports-date','standings'])assert.ok(html.includes('id="'+id+'"'));
 }
 for(const route of ['/api/sports-scores?date=2026-10-08','/api/sports-standings?league=MLB']){const res=await request(route,{headers:{Cookie:auth}});assert.equal(res.status,200);assert.equal((await res.json()).path,route);}
});

test('Mail page and all mail APIs require the existing workspace session', async()=>{
 assert.equal((await request('/email')).status,303);
 for(const route of ['/api/mail/status','/api/mail/unread','/api/mail/messages?account=lexiinxs%40gmail.com','/api/mail/send','/email/oauth/callback']){
  const res=await request(route);assert.equal(res.status,route.startsWith('/api/')?401:303,route);
 }
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const res=await request('/email',{headers:{Cookie:auth}});assert.equal(res.status,200);
 const html=await res.text();assert.ok(html.includes('lexiinxs@gmail.com'));assert.ok(html.includes('id="email-compose-dialog"'));
 const callback=await request('/email/oauth/callback?code=fixture&state=fixture',{headers:{Cookie:auth}});assert.equal(callback.status,200);assert.match(callback.headers.get('cache-control'),/no-store/);
});
test('Mail writes validate session, origin, method and JSON before contacting the bridge',async()=>{
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const headers={Cookie:auth,Origin:base,'Content-Type':'application/json'};
 assert.equal((await request('/api/mail/send',{method:'POST',headers:{...headers,Origin:'https://evil.example'},body:'{}'})).status,403);
 assert.equal((await request('/api/mail/send',{method:'POST',headers:{Cookie:auth},body:'{}'})).status,403);
 assert.equal((await request('/api/mail/send',{method:'GET',headers})).status,405);
 assert.equal((await request('/api/mail/status',{method:'POST',headers,body:'{}'})).status,405);
 assert.equal((await request('/api/mail/unknown',{headers})).status,404);
 assert.equal((await request('/api/mail/connect',{method:'POST',headers,body:'{invalid'})).status,400);
 assert.equal((await request('/api/mail/connect',{method:'POST',headers:{...headers,'Content-Type':'text/plain'},body:'{}'})).status,415);
 const res=await request('/api/mail/connect',{method:'POST',headers,body:JSON.stringify({email:'lexiinxs@gmail.com'})});assert.equal(res.status,200);const result=await res.json();assert.equal(result.path,'/api/mail/connect');assert.equal(result.method,'POST');assert.deepEqual(JSON.parse(result.body),{email:'lexiinxs@gmail.com'});
 const unread=await request('/api/mail/unread',{headers:{Cookie:auth}});assert.equal(unread.status,200);assert.equal((await unread.json()).path,'/api/mail/unread');
});
test('Mail tab is present on all dashboard pages and Briefing has a compact mail notification',async()=>{
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 for(const route of ['/','/sports','/stocks','/woodbine','/woodbine-stats','/dashboard','/dashboard#health-backups','/tools','/cameras','/email']){
  const html=await(await request(route,{headers:{Cookie:auth}})).text();assert.ok(html.includes('href="/email" aria-label="Mail"'),route);
  if(route==='/'){assert.ok(html.includes('id="briefing-mail"'));assert.ok(html.includes('/mail-notification.js'));}
 }
});

test('Only exact Mail informational routes and their stylesheet are public',async()=>{
 for(const route of ['/mail-info','/privacy','/terms','/mail-public.css']){
  const res=await request(route);assert.equal(res.status,200,route);assert.equal(res.headers.get('location'),null);
  assert.match(res.headers.get('content-security-policy'),/default-src 'none'/);
  assert.equal((await request(route,{method:'HEAD'})).status,200);
  assert.equal((await request(route,{method:'POST',body:'{}'})).status,405);
 }
 const home=await(await request('/mail-info')).text();assert.ok(home.includes('href="/privacy"'));assert.ok(home.includes('href="/terms"'));assert.ok(home.includes('INXS Mail'));
 const privacy=await(await request('/privacy')).text();assert.ok(privacy.includes('Limited Use'));assert.ok(privacy.includes('Disconnect'));
 for(const route of ['/','/email','/email.html','/mail-info.html','/privacy.html','/terms.html','/mail-public.css/other','/email.js','/mail-info/../email'])assert.equal((await request(route)).status,303,route);
 for(const route of ['/api/mail/status','/api/mail/unread','/api/mail/message','/api/cameras'])assert.equal((await request(route)).status,401,route);
});

test('Local Empty Trash requires session and same-origin JSON and only forwards to the bridge',async()=>{
 const route='/api/mail/empty-trash',body=JSON.stringify({account:'lexiinxs@gmail.com',page:''});
 assert.equal((await request(route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body})).status,401);
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const headers={Cookie:auth,Origin:base,'Content-Type':'application/json'};
 assert.equal((await request(route,{headers:{Cookie:auth}})).status,405);
 assert.equal((await request(route,{method:'POST',headers:{...headers,Origin:'https://invalid.example'},body})).status,403);
 const res=await request(route,{method:'POST',headers,body});assert.equal(res.status,200);
 const result=await res.json();assert.equal(result.path,route);assert.equal(result.method,'POST');assert.deepEqual(JSON.parse(result.body),JSON.parse(body));
});

test('Dashboard includes health and backups and retired Health routes redirect after authentication',async()=>{
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const html=await(await request('/dashboard',{headers:{Cookie:auth}})).text();
 for(const id of ['timeline-panel','schedules-panel','health-backups','health-services','health-storage','backup-cards','codex-usage','refresh-health','refresh-codex'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.includes('data-overview-view="health"'));assert.ok(html.includes('/codex-usage.js'));
 for(const route of ['/health','/health/','/health.html']){
  const unauth=await request(route);assert.equal(unauth.status,303);assert.match(unauth.headers.get('location'),/^\/login/);
  const res=await request(route,{headers:{Cookie:auth}});assert.equal(res.status,303);assert.equal(res.headers.get('location'),'/dashboard#health-backups');
 }
 for(const route of ['/','/dashboard','/sports','/stocks','/woodbine','/woodbine-stats','/tools','/cameras','/email']){
  const page=await(await request(route,{headers:{Cookie:auth}})).text();
  assert.doesNotMatch(page,/aria-label="Health & backups"/);
  const rail=page.match(/<aside class="rail"[^]*?<\/aside>/)[0];assert.equal((rail.match(/class="rail-link/g)||[]).length,11,route);
  assert.match(rail,/href="\/dashboard" aria-label="Dashboard"/);
 }
 const briefing=await(await request('/',{headers:{Cookie:auth}})).text();assert.ok(briefing.includes('href="/dashboard#health-backups"'));
});

test('Woodbine Claims page and its snapshot use the existing authenticated workspace',async()=>{
 assert.equal((await request('/woodbine-claims')).status,303);
 assert.equal((await request('/claims.js')).status,303);
 assert.equal((await request('/api/woodbine-claims')).status,401);
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const res=await request('/woodbine-claims',{headers:{Cookie:auth}});assert.equal(res.status,200);
 const html=await res.text();assert.ok(html.includes('id="claims-daily"'));assert.ok(html.includes('id="claims-year"'));
 assert.match(html,/class="rail-link selected" aria-current="page" href="\/woodbine-claims"/);
 const api=await request('/api/woodbine-claims',{headers:{Cookie:auth}});assert.equal(api.status,200);
 assert.equal((await api.json()).path,'/api/woodbine-claims');assert.match(api.headers.get('cache-control'),/no-store/);
 assert.equal((await request('/api/woodbine-claims',{method:'POST',headers:{Cookie:auth}})).status,405);
});

test('CDR Market Watch and its assets require the existing INXS login',async()=>{
 const paths=['/cdr-market-watch','/cdr-market-watch.js','/cdr-market-watch.css','/cdr-catalog.json'];
 for(const route of paths)assert.equal((await request(route)).status,303,route);
 const fresh=await login(password),auth=fresh.headers.get('set-cookie').split(';')[0];
 const headers={Cookie:auth};
 const page=await request(paths[0],{headers});assert.equal(page.status,200);
 const html=await page.text();assert.match(html,/CDR Market Watch/);assert.match(html,/15 min delayed/);assert.match(html,/NEO:ANTR/);assert.match(html,/embed-widget-market-quotes/);
 for(const route of paths.slice(1))assert.equal((await request(route,{headers})).status,200,route);
 const catalog=await(await request(paths[3],{headers})).json();assert.equal(catalog.length,41);assert.equal(new Set(catalog.map(x=>x.symbol)).size,41);
 const names=catalog.map(x=>x.name);assert.deepEqual(names,[...names].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
 const config=JSON.parse(html.match(/embed-widget-market-quotes\.js" async>(\{[^]*?\})<\/script>/)[1]);
 assert.equal(config.symbolsGroups.length,1);assert.deepEqual(config.symbolsGroups[0].symbols.map(x=>x.name),catalog.map(x=>'NEO:'+x.symbol));
 const nav=await(await request('/navigation.js',{headers})).text();assert.match(nav,/stocks-submenu/);assert.match(nav,/cdr-market-watch/);
});
const scannerRoute = '/tools/video-scanner.html';
test('Video Scanner requires sign-in and exposes the fixed Windows launcher', async () => {
  const unauthenticated = await request(scannerRoute);
  assert.equal(unauthenticated.status, 303);
  assert.equal(unauthenticated.headers.get('location'), '/login?next=' + encodeURIComponent(scannerRoute));

  const signIn = await login(password);
  const headers = { Cookie: signIn.headers.get('set-cookie').split(';')[0] };
  const toolsPage = await (await request('/tools', { headers })).text();
  assert.ok(toolsPage.includes('href="' + scannerRoute + '"'));

  const scannerPage = await request(scannerRoute, { headers });
  assert.equal(scannerPage.status, 200);
  assert.ok((await scannerPage.text()).includes('href="inxs-video-scanner:open"'));
});
