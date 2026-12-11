// Testes da aba "Cartão recusado" (rodar numa cópia local, como em testes/seguranca.js; porta 8098 e banco novo).
// Uso: node testes/recusados.js CAMINHO/painel-dados/painel.sqlite
const {chromium}=require('playwright');const {execSync}=require('child_process');
const B='http://127.0.0.1:8098/painel/';const DB=process.argv[2];
const sql=q=>execSync('php '+__dirname+'/sql.php '+JSON.stringify(DB)+' '+JSON.stringify(q)).toString().trim();
const ok=(n,c)=>{console.log((c?'PASSOU ':'FALHOU ')+n); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();const p=await (await b.newContext()).newPage();
await p.route(/tailwind|fonts/,r=>r.abort());
await p.goto(B+'configurar.php');await p.fill('[name=codigo]','TEST-CODE-0000');await p.fill('[name=email]','dono@exemplo.com');await p.fill('[name=senha]','SenhaForte123');await p.fill('[name=senha2]','SenhaForte123');
await Promise.all([p.waitForNavigation(),p.click('button')]);
const agora=new Date();const f=(d)=>{const x=new Date(agora.getTime()-d*864e5);return x.toISOString().slice(0,19).replace('T',' ');};
const ins=(ped,pid,prod,nome,email,tel,sit,dias,valor)=>sql(`insert into vendas (pedido,produto_id,produto,valor_centavos,situacao,pagamento,nome,email,whatsapp,criado_em,atualizado_em) values ('${ped}','${pid}','${prod}',${valor},'${sit}','Cartão','${nome}','${email}','${tel}','${f(dias)}','${f(dias)}')`);
ins('R1','P1','Livro Digital','Maria da Silva','maria@x.com','11999990001','Recusado',1,9700);
ins('R2','P1','Livro Digital','Joao <img src=x onerror=alert(1)>','joao@x.com','11999990002','Recusado',2,9700);
ins('R3','P1','Livro Digital','Ana Recuperada','ana@x.com','11999990003','Recusado',3,9700);
ins('K3','P1','Livro Digital','Ana Recuperada','ana@x.com','11999990003','Pago',2,9700);   // pagou depois: sai da lista
ins('R4','P2','Servidor 4.0','Carlos Outro Produto','carlos@x.com','11999990004','Recusado',2,6700);
ins('K4','P1','Livro Digital','Carlos Outro Produto','carlos@x.com','11999990004','Pago',1,9700); // pagou OUTRO produto: continua na lista
ins('R5','P1','Livro Digital','Antiga Demais','velha@x.com','11999990005','Recusado',40,9700);
ins('W1','P1','Livro Digital','Aguardando Pix','pix@x.com','11999990006','Aguardando pagamento',1,9700);
let alerta=false;p.on('dialog',async d=>{alerta=true;await d.dismiss()});
await p.goto(B+'?aba=recusados');
const txt=await p.textContent('main');
ok('aba existe no menu',(await p.textContent('nav')).includes('Cartão recusado'));
ok('mostra Maria (recusada)',txt.includes('Maria da Silva'));
ok('mostra Carlos (pagou outro produto, segue na lista)',txt.includes('Carlos Outro Produto'));
ok('NÃO mostra Ana (pagou depois o mesmo produto)',!txt.includes('Ana Recuperada'));
ok('NÃO mostra recusada de 40 dias (período 15 dias)',!txt.includes('Antiga Demais'));
ok('NÃO mostra quem só gerou Pix (é da outra aba)',!txt.includes('Aguardando Pix'));
ok('nome malicioso aparece como texto e não executa',!alerta&&(await p.content()).includes('&lt;img src=x'));
await p.goto(B+'?aba=recusados&dias=45');ok('período 45 dias traz a antiga',(await p.textContent('main')).includes('Antiga Demais'));
// config: link inválido recusado
await p.goto(B+'?aba=recusados');
await p.fill('textarea[name=modelo]','Oi {nome}, tente de novo o {produto}.{cupom_frase}{link_frase}');
await p.fill('input[name=cupom]','VOLTA10<script>');await p.fill('input[name=link]','https://site-falso.com/x');
await Promise.all([p.waitForLoadState(),p.click('form:has(input[name=acao][value=config]) button')]);
ok('link de outro site é recusado e nada é salvo',(await p.textContent('main')).includes('precisa começar com https://pay.kiwify.com.br')&&sql("select count(*) from ajustes where chave='link_recusado'")==='0');
// config válida
await p.fill('textarea[name=modelo]','Oi {nome}, tente de novo o {produto}.{cupom_frase}{link_frase}');
await p.fill('input[name=cupom]','VOLTA10<script>');await p.fill('input[name=link]','https://pay.kiwify.com.br/uSmfO5o?coupon=VOLTA10');
await Promise.all([p.waitForNavigation(),p.click('form:has(input[name=acao][value=config]) button')]);
ok('config salva; cupom limpo de caracteres perigosos',sql("select valor from ajustes where chave='cupom_recusado'")==='VOLTAscript'||sql("select valor from ajustes where chave='cupom_recusado'")==='VOLTA10script');
const msg=await p.inputValue('.js-msg >> nth=0');
ok('mensagem leva cupom, link, nome e fechamento',/Oi Maria|Oi Carlos/.test(msg)&&msg.includes('liberei o cupom')&&msg.includes('Para finalizar: https://pay.kiwify.com.br/uSmfO5o')&&msg.includes('Equipe Instituto Formare'));
// contatado
const id=sql("select id from vendas where pedido='R1'");
await p.evaluate(async([u,i])=>{const t=document.querySelector('input[name=csrf]').value;const d=new FormData();d.append('csrf',t);d.append('acao','contatado');d.append('tipo','venda');d.append('id',i);d.append('ajax','1');await fetch(u,{method:'POST',body:d,credentials:'same-origin'});},[B+'?aba=recusados',id]);
await p.goto(B+'?aba=recusados');ok('marcada como contatada some da lista',!(await p.textContent('main')).includes('Maria da Silva'));
await p.goto(B+'?aba=recusados&todos=1');ok('aparece em "mostrar contatados"',(await p.textContent('main')).includes('Maria da Silva'));
// CSRF
const st=await p.evaluate(async u=>{const d=new FormData();d.append('csrf','errado');d.append('acao','config');d.append('modelo','x');return (await fetch(u,{method:'POST',body:d,credentials:'same-origin'})).status;},B+'?aba=recusados');
ok('config sem token CSRF recusada ('+st+')',st===400);
// buscar na Kiwify sem chave
await p.goto(B+'?aba=recusados');await Promise.all([p.waitForLoadState(),p.click('form:has(input[name=acao][value=atualizar]) button')]);
ok('buscar sem a chave da API avisa em vez de quebrar',(await p.textContent('main')).includes('Falta cadastrar a chave da API'));
// sem login
const q=await (await b.newContext()).newPage();await q.goto(B+'?aba=recusados');ok('sem login vai para o login',q.url().includes('entrar.php'));
// outras abas continuam
for(const a of ['paginas','links','campanhas','vendas','recuperacao','ajustes']){await p.goto(B+'?aba='+a);const t=await p.textContent('body');ok('aba '+a+' sem erro de PHP',!/Fatal|Parse error|Warning:/.test(t));}
await b.close();})();
