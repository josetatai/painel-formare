# Painel Instituto Formare

Painel com login em https://land.institutoformare.com.br/painel/ (PHP 8 + SQLite, hospedado na Hostinger).

Abas:
- **Landing pages**: contagem própria das landing pages (visitas, seções vistas, tempo, cliques nos botões de compra, origem, aparelho). As páginas enviam os eventos para `coleta.php`.
- **Campanhas**: todas as campanhas das contas de anúncio da Meta (token de usuário do sistema com `ads_read`, cadastrado em Ajustes), com cache de 15 minutos.
- **Vendas**: vendas de todos os produtos da Kiwify, recebidas pelo webhook `kiwify.php` (assinatura HMAC-SHA1 com o token cadastrado em Ajustes). Guarda nome, e-mail e WhatsApp; não guarda CPF nem endereço.
- **Recuperação de carrinho**: Pix/boleto não pago e checkout abandonado, com mensagem editável e envio por WhatsApp ou e-mail.
- **Cartão recusado**: compras recusadas no cartão (situação "Recusado", vindas do webhook `order_rejected` ou da busca pela API da Kiwify), com mensagem, cupom e link de pagamento editáveis para oferecer Pix ou desconto. Quem comprar o mesmo produto depois sai da lista.
- **Diagnóstico do webhook** (Ajustes, item 6, temporário até 10/01/2027): guarda o corpo dos avisos da Kiwify (sem CPF/endereço/cartão) para descobrir em qual campo vem a resposta de uma pergunta do checkout; a tela mostra só nomes de campos e a resposta, nunca dados do comprador. Teste: `testes/diagnostico.js`.
- **Ajustes**: tokens da Kiwify e da Meta, contas de anúncio e troca de senha.

Os dados ficam em `painel-dados/painel.sqlite`, fora da pasta pública (ou em `dados/`, bloqueada pelo `.htaccess`). Nenhum segredo fica no repositório: senha, tokens e banco ficam só no servidor.

Publicação: `POST /api/hosting/v1/accounts/u411572393/websites/land.institutoformare.com.br/git/repositories/deploy` com `directory: painel`.
