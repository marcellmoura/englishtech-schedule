# EnglishTech Schedule

Estou desenvolvendo este aplicativo para organizar as aulas individuais da EnglishTech, como parte das disciplinas de Programação para Dispositivos Móveis e Projeto Extensionista IV.

A ideia é reunir a agenda, os cancelamentos e as reposições em um só lugar. Cada pessoa entra com seu perfil e vê as informações que fazem parte da sua rotina.

## O que já funciona

- Login com perfis de aluno, professor e administrativo.
- Cadastro de alunos e professores, edição dos dados e controle de acesso.
- Cadastro e edição de aulas, com verificação de conflito de horários.
- Aviso de ausência do aluno e cancelamento pelo professor ou administrativo.
- Agendamento de reposições vinculadas à aula original.
- Registro de aula realizada ou aluno ausente.
- Filtros da agenda, histórico de ocorrências, avisos internos e resumo mensal.

Quando o aluno informa a ausência com pelo menos 24 horas de antecedência, tem direito à reposição. Com menos de 24 horas, a aula é contabilizada. As reposições são organizadas pelo administrativo.

## Tecnologias

O aplicativo usa React Native com Expo e TypeScript. A navegação é feita com React Navigation, e as requisições usam Axios.

A API foi feita com Node.js, Express e SQLite. As regras e os dados ficam no servidor; o aplicativo consulta e envia as alterações pela API.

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

## Verificações

```bash
npm run typecheck
npm --prefix server run typecheck
npm test
npm run test:api
npm run db:check
```

O último comando confere a integridade de um banco já criado. Os testes usam dados temporários.

## Situação atual

O projeto está em versão beta, com testes pelo Expo Go no iPhone. A validação em Android e as notificações push ainda estão pendentes. Os avisos internos já funcionam no aplicativo.
