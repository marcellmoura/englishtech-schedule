# EnglishTech Schedule

Aplicativo de celular para organizar aulas particulares: agenda, cancelamentos e reposições em um só lugar.

![Três telas do aplicativo: a agenda da administração, a do professor e a do aluno](docs/imagens/telas.png)

Fiz este aplicativo para as aulas individuais da EnglishTech, uma escola de inglês, como parte das disciplinas de Programação para Dispositivos Móveis e Projeto Extensionista IV. Está em **versão beta**, e as telas usam dados fictícios.

## O que cada pessoa faz

| Perfil | No aplicativo |
| --- | --- |
| Aluno | Vê as próprias aulas e avisa quando vai faltar |
| Professor | Vê a agenda, cancela aulas e registra se a aula aconteceu ou se o aluno faltou |
| Administrativo | Cadastra pessoas e aulas, cancela, marca reposições e consulta o histórico |

Todos têm avisos dentro do aplicativo e um resumo mensal.

**A regra da reposição:** quem avisa a falta com pelo menos 24 horas de antecedência tem direito a repor a aula. Com menos de 24 horas, a aula é contabilizada. O sistema também verifica conflito de horários ao marcar uma aula.

## Tecnologias

- **Aplicativo:** React Native com Expo, TypeScript, React Navigation e Axios
- **API:** Node.js, Express e SQLite

As regras e os dados ficam no servidor. O aplicativo consulta e envia as alterações pela API.

## Como executar

É necessário ter Node.js 24, a partir da versão 24.14, e o Expo Go no celular. Os comandos abaixo devem ser executados na pasta do projeto.

### Instalar as dependências

```bash
npm ci
npm --prefix server ci
```

### Criar os dados de demonstração

```bash
npm --prefix server run seed:demo
```

Esse comando cria o banco local, três contas e algumas aulas fictícias. Para incluir mais alunos, professores e cenários de teste, execute também:

```bash
npm --prefix server run seed:scenarios
```

Os seeds preservam os registros existentes. Repetir os comandos não redefine senhas, datas ou resultados.

### Configurar a conexão

Crie um arquivo `.env.local` na raiz do projeto com o endereço do computador na rede:

```env
EXPO_PUBLIC_API_URL=http://IP_DO_COMPUTADOR:3000
```

Substitua `IP_DO_COMPUTADOR` pelo IP real. O celular precisa conseguir acessar esse endereço. Para os testes locais, conecte os dois aparelhos à mesma rede ou conecte o computador ao acesso pessoal do celular.

### Iniciar a API

Em um terminal, execute:

```bash
HOST=0.0.0.0 npm run api
```

Esse comando funciona no macOS e Linux. No PowerShell do Windows, use:

```powershell
$env:HOST="0.0.0.0"
npm run api
```

No navegador do celular, confira `http://IP_DO_COMPUTADOR:3000/health`. A resposta deve indicar `status: ok` e `database: connected`.

### Iniciar o aplicativo

Em outro terminal, execute:

```bash
npx expo start --clear
```

Abra o QR Code no Expo Go e mantenha os dois terminais em execução. Se mudar de rede, confira o IP, atualize `.env.local` e reinicie o Expo.

### Contas de demonstração

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Administrativo | ana@englishtech.com | 123456 |
| Professor | daniel@englishtech.com | 123456 |
| Aluno | marcell@englishtech.com | 123456 |

São contas para testar o projeto com dados fictícios. O banco criado pelos seeds fica em `server/data/englishtech.sqlite` e não é enviado ao repositório.

## Testes

```bash
npm run typecheck
npm --prefix server run typecheck
npm test
npm run test:api
npm run db:check
```

O último comando confere a integridade de um banco já criado. Os testes usam dados temporários.

## Organização

```text
src/components/   Componentes reutilizados nas telas
src/screens/      Telas do aplicativo
src/contexts/     Estado compartilhado de sessão, aulas e avisos
src/services/     Comunicação com a API
src/types/        Tipos e contratos
src/utils/        Funções de apoio e cálculos
src/theme/        Cores e estilos compartilhados
server/src/       API, regras e acesso ao banco
tests/            Testes do aplicativo
server/tests/     Testes da API
assets/           Imagens e identidade visual
```

## O que falta

- Testar em Android. Até agora, os testes foram pelo Expo Go no iPhone.
- Notificações push. Os avisos internos já funcionam.

## Licença

[MIT](LICENSE). O projeto partiu do modelo inicial da Expo.

## Autor

Marcell Moura · [site](https://marcellmoura.github.io) · [LinkedIn](https://www.linkedin.com/in/marcell-moura-397ba8271/)
