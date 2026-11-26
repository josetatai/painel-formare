// Testes de segurança do painel (rodar de novo depois de qualquer mudança). Nunca rodar contra o site no ar.
// Como rodar (numa cópia local, com PHP e Playwright):
//   1. copie o painel para PASTA/a/b/c/painel   (o banco de teste fica em PASTA/a/painel-dados)
//   2. php testes/preparar.php PASTA/a/b/c/painel/lib.php   (troca o código de acesso por TEST-CODE-0000 só na cópia)
//      e troque sleep(2) por usleep(1000) na cópia, para o teste não demorar
//   3. cd PASTA/a/b/c && php -S 127.0.0.1:8099
//   4. node testes/seguranca.js PASTA/a/painel-dados/painel.sqlite   -> todas as linhas devem dizer PASSOU
const {chromium}=require('playwright');const crypto=require('crypto');const {execSync}=require('child_process');
const B='http://127.0.0.1:8099/painel/';const DB=process.argv[2];
const sql=q=>execSync('php '+__dirname+'/sql.php '+JSON.stringify(DB)+' '+JSON.stringify(q)).toString().trim();
const post=async(pg,url,campos)=>pg.evaluate(async([u,c])=>{const f=new FormData();for(const k in c)f.append(k,c[k]);const r=await fetch(u,{method:'POST',body:f,credentials:'same-origin',redirect:'manual'});return r.status;},[url,campos]);
const get=async(pg,url)=>pg.evaluate(async u=>(await fetch(u,{credentials:'same-origin'})).text(),url);
const ok=(n,c)=>console.log((c?'PASSOU ':'FALHOU ')+n);
(async()=>{const b=await chromium.launch();
const A=await b.newContext();const p=await A.newPage();await p.route(/tailwind|fonts/,r=>r.abort());
// 1. primeiro acesso
await p.goto(B+'configurar.php');
await p.fill('[name=codigo]','TEST-CODE-0000');await p.fill('[name=email]','dono@exemplo.com');await p.fill('[name=senha]','SenhaForte123');await p.fill('[name=senha2]','SenhaForte123');
await Promise.all([p.waitForNavigation(),p.click('button')]);ok('primeiro acesso e entrada no painel',p.url().includes('aba=ajustes'));
// 2. /admin sem login: página e exportação
const X=await b.newContext();const q=await X.newPage();
let r=await q.goto(B+'index.php?aba=vendas');ok('painel sem login manda para o login',q.url().includes('entrar.php'));
r=await q.goto(B+'exportar.php');ok('planilha sem login bloqueada',q.url().includes('entrar.php'));
for(const f of ['lib.php','meta.php']){r=await X.request.get(B+f);ok(f+' não entrega nada útil ('+r.status()+')',(await r.text()).length===0||r.status()>=400);}
// 3. segunda sessão (outro aparelho)
const C=await b.newContext();const p2=await C.newPage();await p2.route(/tailwind|fonts/,r=>r.abort());
await p2.goto(B+'entrar.php');await p2.fill('[name=usuario]','dono@exemplo.com');await p2.fill('[name=senha]','SenhaForte123');await Promise.all([p2.waitForNavigation(),p2.click('button')]);
ok('login no segundo aparelho',!p2.url().includes('entrar.php'));
// 4. trocar e-mail sem senha atual
await p.goto(B+'?aba=ajustes');
let tok=await p.inputValue('input[name=csrf]');
r=await post(p,B+'?aba=ajustes',{csrf:tok,acao:'email',email:'invasor@exemplo.com',atual:''});
ok('trocar e-mail sem a senha atual é recusado',sql("select valor from ajustes where chave='email'")==='dono@exemplo.com');
// 5. CSRF
r=await post(p,B+'?aba=ajustes',{csrf:'errado',acao:'email',email:'invasor@exemplo.com',atual:'SenhaForte123'});
ok('formulário sem token (CSRF) recusado ('+r+')',r===400&&sql("select valor from ajustes where chave='email'")==='dono@exemplo.com');
// 6. trocar senha derruba o outro aparelho
r=await post(p,B+'?aba=ajustes',{csrf:tok,acao:'senha',atual:'SenhaForte123',nova:'OutraSenha456'});
await p2.goto(B+'?aba=vendas');ok('após trocar a senha, o outro aparelho é desconectado',p2.url().includes('entrar.php'));
await p.goto(B+'?aba=vendas');ok('quem trocou a senha continua conectado',!p.url().includes('entrar.php'));
// 7. limite de tentativas no login
const D=await b.newContext();const d=await D.newPage();await d.goto(B+'entrar.php');
let msg='';for(let i=0;i<21;i++){await d.fill('[name=usuario]','dono@exemplo.com');await d.fill('[name=senha]','chute'+i);await Promise.all([d.waitForLoadState(),d.click('button')]);msg=await d.textContent('main');}
ok('após 20 senhas erradas, a conexão é barrada',msg.includes('Muitas tentativas'));
await d.fill('[name=usuario]','dono@exemplo.com');await d.fill('[name=senha]','OutraSenha456');await Promise.all([d.waitForLoadState(),d.click('button')]);
ok('barrada até com a senha certa (o atacante não sabe se acertou)',d.url().includes('entrar.php'));
// 8. esqueci: no máximo 3 e-mails por hora
const E=await b.newContext();const e=await E.newPage();
for(let i=0;i<5;i++){await e.goto(B+'esqueci.php');await e.fill('[name=email]','dono@exemplo.com');await Promise.all([e.waitForLoadState(),e.click('button')]);}
ok('no máximo 3 links de senha por hora ('+sql("select count(*) from limites where chave='email_reset'")+')',sql("select count(*) from limites where chave='email_reset'")==='3');
// 9. webhook: sem assinatura / assinatura falsa / pagamento falso regredindo
sql("insert or replace into ajustes values('kiwify_token','tok_teste')");
const corpo=o=>JSON.stringify(o);const ass=s=>crypto.createHmac('sha1','tok_teste').update(s).digest('hex');
const pago=corpo({order_id:'P1',webhook_event_type:'order_approved',order_status:'paid',Product:{product_id:'X',product_name:'Livro'},Customer:{full_name:'<img src=x onerror=alert(1)>',email:'a@b.c'},Commissions:{charge_amount:9700,my_commission:8000}});
r=await X.request.post(B+'kiwify.php',{data:pago,headers:{'content-type':'application/json'}});ok('aviso de venda sem assinatura recusado ('+r.status()+')',r.status()===401);
r=await X.request.post(B+'kiwify.php?signature=abc',{data:pago,headers:{'content-type':'application/json'}});ok('aviso com assinatura falsa recusado ('+r.status()+')',r.status()===401);
r=await X.request.post(B+'kiwify.php?signature='+ass(pago),{data:pago,headers:{'content-type':'application/json'}});ok('aviso verdadeiro aceito',r.status()===200&&sql("select situacao from vendas where pedido='P1'")==='Pago');
const volta=corpo({order_id:'P1',webhook_event_type:'pix_created',order_status:'waiting_payment',Product:{product_id:'X'}});
await X.request.post(B+'kiwify.php?signature='+ass(volta),{data:volta,headers:{'content-type':'application/json'}});
ok('venda paga não volta para "aguardando" com aviso repetido',sql("select situacao from vendas where pedido='P1'")==='Pago');
// 10. XSS: nome malicioso aparece como texto
let alerta=false;p.on('dialog',async dd=>{alerta=true;await dd.dismiss()});
await p.goto(B+'?aba=vendas&per=hoje');await p.waitForTimeout(300);
ok('nome com script aparece como texto, sem executar',!alerta&&(await p.content()).includes('&lt;img src=x'));
// 11. planilha com fórmula
sql("update vendas set nome='=HYPERLINK(\\\"http://x\\\")' where pedido='P1'");
const csv=await get(p,B+'exportar.php?de=2000-01-01&ate=2100-01-01');
ok('planilha não transforma nome em fórmula',csv.includes("\"'=HYPERLINK"));
// 12. coleta: limite por conexão
let st=[];for(let i=0;i<305;i++){const rr=await X.request.post(B+'coleta.php',{data:JSON.stringify({t:'visita',p:'/teste/',v:'v'+i}),headers:{'content-type':'text/plain',origin:'https://land.institutoformare.com.br'}});st.push(rr.status());}
ok('coleta barra excesso da mesma conexão (204 até 300, depois 429)',st.slice(0,300).every(s=>s===204)&&st[303]===429);
r=await X.request.post(B+'coleta.php',{data:'{}',headers:{origin:'https://site-falso.com'}});ok('coleta recusa outro site ('+r.status()+')',r.status()===403);
// 13. SQL injection em filtros
const inj=await get(p,B+"exportar.php?de=2000-01-01&ate=2100-01-01&produto="+encodeURIComponent("' OR 1=1 --"));
ok('filtro com SQL injection não vaza vendas',inj.includes('Pedido')&&inj.trim().split('\n').length===1);
await b.close();})();
