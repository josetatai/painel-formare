# Painel de análise de vendas do Instituto Formare

Lido automaticamente pelo Claude Code. **Este repositório é público**: nada de e-mail pessoal, tokens, senhas ou códigos de acesso aqui.

- O **guia completo** (como tudo foi criado, como funciona, como publicar na Hostinger, regras do José e pendências)
  está no `CLAUDE.md` do repositório privado `josetatai/landing-cartilha-licitacoes`. Se ele não estiver nesta sessão,
  peça para adicioná-lo antes de mexer em algo grande.
- Falar com o José sempre em português simples. Mostrar antes de publicar mudanças grandes.
- Resumo técnico: PHP 8 + SQLite, sem framework. Ver `README.md` e o cabeçalho de cada arquivo.
- Segurança: não remover os limites de tentativa, a checagem de sessão (`sessao_versao`), o CSRF, o escape `h()`,
  a assinatura do webhook nem a CSP. Depois de qualquer mudança, rodar `testes/seguranca.js` numa cópia local (instruções no topo do arquivo).
- Publicação: manual pela API da Hostinger (pasta `painel`), depois limpar o CDN. Detalhes no guia privado.
