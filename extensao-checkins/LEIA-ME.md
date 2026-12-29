# 3REX Diárias (programinha do Chrome)

Plano B enquanto a integração oficial do Wellhub e da TotalPass não sai. De 2 em 2 minutos, das 4h45 às 22h30, lê os check-ins **já validados** e ativa a diária do aluno no 3REX FIT. Não valida, não cancela e não muda nada nas páginas deles.

- **Wellhub:** acha pelo nome. A página diz se é Cross ou musculação.
- **TotalPass:** acha pelo CPF. A modalidade vem da agenda deles (quem reservou a aula). Sem reserva, entra como musculação.
- **Sem cadastro:** cria um só com o nome (na TotalPass, também com o CPF).
- **Dois cadastros com o mesmo nome:** não escolhe; avisa para ativar na mão.
- Usa três abas fixadas, com os logins que já estão no Chrome. Não guarda senha.
- Se uma página falhar duas vezes seguidas, ou se um check-in ficar muito tempo sem validar, aparece um aviso no computador.

Instalar em **um só computador**: `chrome://extensions` > Modo do desenvolvedor > Carregar sem compactação > esta pasta.

Atualizar: trocar os arquivos da pasta e clicar na setinha do programinha em `chrome://extensions`.

Testes: `node --test testes/extensao.test.js`
