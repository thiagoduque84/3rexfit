# 3REX FIT

Sistema da 3REX Training Club.

- `/` sistema da academia (equipe)
- `/aluno/` app do aluno (instalável)
- `/pro/` 3REX FIT PRO (professor)
- `/pilates/` app dos professores de Pilates (login criado no sistema, em Professores de Pilates)
- `/tv/` tela de check-in da recepção

Os dados ficam no Firebase (projeto rex-fit-10f0d), protegidos por login e regras de acesso.

`android-widget/`: widget do sistema para a tela inicial do Android (só leitura, com o login da equipe). Montar com `android-widget/montar.sh`; conferir as contas com `testes/widget/widget.test.js`.
