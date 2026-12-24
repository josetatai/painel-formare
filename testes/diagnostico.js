// Testes do diagnóstico temporário do webhook (rodar numa cópia local, como em testes/seguranca.js; porta 8097 e banco novo).
// Uso: node testes/diagnostico.js CAMINHO/painel-dados/painel.sqlite
const {chromium}=require('playwright');const crypto=require('crypto');const {execSync}=require('child_process');
const B='http://127.0.0.1:8097/painel/';const DB=process.argv[2];
const sql=q=>execSync('php '+__dirname+'/sql.php '+JSON.stringify(DB)+' '+JSON.stringify(q)).toString().trim();
const ok=(n,c)=>{console.log((c?'PASSOU ':'FALHOU ')+n); if(!c) process.exitCode=1;};
const ass=s=>crypto.createHmac('sha1','tok_teste').update(s).digest('hex');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext();const p=await ctx.newPage();await p.route(/tailwind|fonts/,r=>r.abort());
await p.goto(B+'configurar.php');await p.fill('[name=codigo]','TEST-CODE-0000');await p.fill('[name=email]','dono@exemplo.com');await p.fill('[name=senha]','SenhaForte123');await p.fill('[name=senha2]','SenhaForte123');
await Promise.all([p.waitForNavigation(),p.click('button')]);
sql("insert or replace into ajustes values('kiwify_token','tok_teste')");
const X=await b.newContext();
const envia=async(o,sig)=>{const c=JSON.stringify(o);return (await X.request.post(B+'kiwify.php?signature='+(sig??ass(c)),{data:c,headers:{'content-type':'application/json'}})).status();};
const base=(id,extra)=>Object.assign({order_id:id,webhook_event_type:'order_approved',order_status:'paid',Product:{product_id:'X',product_name:'Livro'},
  Customer:{full_name:'Maria Teste Silva',email:'maria.teste@exemplo.com',mobile:'11988887777',CPF:'12345678909',Address:{street:'Rua Secreta 10',zipcode:'01001000'}},Commissions:{charge_amount:9700,my_commission:8000}},extra);
// 1. formato lista
ok('aviso válido aceito',await envia(base('P-LISTA',{checkout_fields:[{label:'Você atua na área pública?',value:'Presto serviço para órgão público (empresa ou autônomo)'}]}))===200);
// 2. assinatura inválida não registra
await envia(base('P-FALSO',{}),'abc');
ok('aviso com assinatura falsa não é registrado',sql("select count(*) from webhook_corpos where pedido='P-FALSO'")==='0');
ok('aviso válido foi registrado',sql("select count(*) from webhook_corpos where pedido='P-LISTA'")==='1');
const corpo=sql("select corpo from webhook_corpos where pedido='P-LISTA'");
ok('CPF e endereço gravados como [oculto]',!corpo.includes('12345678909')&&!corpo.includes('Rua Secreta')&&!corpo.includes('01001000')&&corpo.includes('[oculto]'));
ok('a resposta do checkout foi gravada',corpo.includes('Presto serviço'));
// 3. formato mapa (pergunta no nome do campo) e sem a resposta
await envia(base('P-MAPA',{custom_fields:{'Você atua na área pública?':'Sou servidor(a) público(a)'}}));
await envia(base('P-NADA',{}));
await envia(base('P-XSS',{checkout_fields:[{label:'Você atua na área pública?',value:'Nenhum dos dois <script>alert(1)</script>'}]}));
let alerta=false,aceitar=false;p.on('dialog',async d=>{if(d.type()==='confirm'&&aceitar){await d.accept();}else{alerta=true;await d.dismiss();}});
await p.goto(B+'?aba=ajustes');
const pagina=await p.textContent('main');const html=await p.content();
ok('tela mostra o caminho do campo (formato lista)',pagina.includes('checkout_fields.0.value')&&pagina.includes('Presto serviço para órgão público'));
ok('tela mostra o caminho (formato mapa)',pagina.includes('custom_fields.Você atua na área pública?')&&pagina.includes('Sou servidor(a) público(a)'));
ok('tela avisa quando não há o campo',pagina.includes('Nenhum campo com a pergunta'));
ok('tela NÃO mostra nome, e-mail, telefone, CPF nem endereço',!/Maria Teste|maria\.teste|11988887777|12345678909|Rua Secreta/.test(pagina+html));
ok('texto com script aparece escapado e não executa',!alerta&&html.includes('&lt;script&gt;'));
// 4. consulta à API: pedido inválido e CSRF
const tok=await p.inputValue('input[name=csrf]');
await p.fill('input[name=pedido_api]','ab; drop table');await Promise.all([p.waitForLoadState(),p.click('form:has(input[name=acao][value=sondar_api]) button')]);
ok('pedido com caracteres estranhos é recusado',(await p.textContent('main')).includes('Número do pedido inválido'));
const st=await p.evaluate(async u=>{const d=new FormData();d.append('csrf','errado');d.append('acao','sondar_api');d.append('pedido_api','abcdef123');return (await fetch(u,{method:'POST',body:d,credentials:'same-origin'})).status;},B+'?aba=ajustes');
ok('consulta sem token CSRF recusada ('+st+')',st===400);
// 5. sem login
const q=await (await b.newContext()).newPage();await q.goto(B+'?aba=ajustes');ok('sem login vai para o login',q.url().includes('entrar.php'));
// 6. desligar apaga e para de registrar
aceitar=true;
await p.goto(B+'?aba=ajustes');await Promise.all([p.waitForLoadState(),p.click('form:has(input[name=acao][value=log_desligar]) button')]);
ok('desligar apaga os registros',sql('select count(*) from webhook_corpos')==='0');
await envia(base('P-DEPOIS',{}));
ok('desligado, não registra mais',sql('select count(*) from webhook_corpos')==='0');
// 7. a venda continua sendo gravada normalmente
ok('a venda segue gravada na tabela de vendas',sql("select count(*) from vendas where pedido='P-LISTA'")==='1');
await b.close();})();
