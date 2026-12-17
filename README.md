# iPlay Route

Roteirização das equipes técnicas da iPlay Telecom: mapa das localidades, ordens de serviço, equipes,
rotas otimizadas por vias reais e divisão automática entre equipes.

Aplicação web instalável (PWA) hospedada no Cloudflare Pages, com dados compartilhados no Firebase.
Custo previsto: R$ 0 (planos gratuitos, sem cartão cadastrado).

## Sistema iPlay

O site reúne as ferramentas da iPlay num só lugar, com o mesmo login Google:

- **/** tela inicial: cartões das ferramentas liberadas para a pessoa, pedidos de acesso e usuários (administrador) e importação dos dados do iPlay Tasks antigo.
- **/rotas** roteirização das equipes (o iPlay Route).
- **/tarefas** quadro de tarefas e lembretes (o iPlay Tasks, sem o chat). Coleções `t_team`, `t_tasks` (+ `comments`), `t_log`, `t_reminders`.
- **/ajuda** Central de ajuda, liberada para todos os usuários ativos: assistente de dúvidas (busca nos guias cadastrados, sem IA paga), contatos Enel por ponto (UC, nº do cliente, titular, CNPJ/CPF, endereço) e guias passo a passo. Só administradores editam. Coleções `i_enel`, `i_guides`, `i_questions` (perguntas sem resposta) e `i_meta`. Os dados iniciais (`src/ajuda/seed.ts`) são gravados no primeiro acesso de um administrador.

Cada pessoa tem o próprio cadastro em `users/{email}` com `tools` (ferramentas liberadas; sem o campo = todas), `admin` e `active`. Quem entra sem cadastro pode pedir acesso (`requests/{email}`). As regras do Firestore conferem a ferramenta em cada leitura e gravação.

Anexos e fotos ficam no Cloudflare Workers KV (binding `FILES`, plano gratuito: 1 GB, 25 MiB por arquivo, 1.000 envios por dia), criados pelo Wrangler na primeira publicação. `POST /api/files` envia (login obrigatório), `GET /_blob/<id>` mostra.

Testes locais com o Firebase Emulator: `VITE_EMULATOR=1 npx vite build` liga o aplicativo ao emulador (auth 9099, firestore 8080).

## Como funciona

| Parte | Serviço | Onde fica |
| --- | --- | --- |
| Aplicativo (telas, mapa, cálculo das rotas) | Cloudflare Pages | `src/` |
| Função de rotas (esconde a chave, escolhe o serviço) | Cloudflare Pages Functions | `functions/api/` |
| Banco, sincronização e login Google | Firebase Firestore + Authentication | `src/data/store.ts`, `firestore.rules` |
| Distância e tempo pela estrada | OSRM público; reserva OpenRouteService | coleção `matrix` |
| Mapa de ruas e satélite | CARTO e Esri | `src/ui/map.ts` |
| Navegação no celular | Links do Google Maps (gratuitos) | `src/core/share.ts` |

A distância e o tempo pela estrada entre todas as localidades ficam guardados no banco (coleção `matrix`).
Gerar e dividir rotas usa esses valores e não depende do serviço externo naquele momento. Quando um trecho
ainda não foi calculado e o serviço está fora, o valor aparece com o selo **Estimado** (linha reta × 1,3 a 45 km/h).

## Instalação (uma vez)

### 1. Firebase
1. Em [console.firebase.google.com](https://console.firebase.google.com), crie o projeto `iplay-route` (sem Google Analytics). Mantenha o plano **Spark** (gratuito). Não clique em Upgrade/Blaze.
2. **Build > Firestore Database > Criar banco**: região `southamerica-east1`, modo produção.
3. **Firestore > Regras**: cole o conteúdo de `firestore.rules`, troque `ADMIN_EMAIL` pelo e-mail do administrador e publique.
4. **Build > Authentication > Começar > Google**: ative.
5. **Authentication > Configurações > Domínios autorizados**: adicione `iplay-route.pages.dev` (e o domínio próprio, se houver).
6. **Configurações do projeto > Seus apps > Web (</>)**: registre o app e copie o `firebaseConfig` para `src/config.ts`.

### 2. Cloudflare (Workers, plano gratuito)
1. Em [dash.cloudflare.com](https://dash.cloudflare.com) > **Workers e Pages > Criar aplicativo > Do repositório Git > Conectar GitHub**, escolha o repositório `iplay-route`.
2. Comando de build: `npm run build`. Comando de implantação: `npx wrangler deploy` (já vem preenchido). A configuração está em `wrangler.jsonc`, incluindo `FIREBASE_PROJECT_ID`.
3. Opcional, recomendado: em **Configurações > Variáveis e segredos**, crie o segredo `ORS_KEY` com uma chave gratuita de [openrouteservice.org](https://openrouteservice.org/dev/#/signup) (serviço de rotas reserva).
4. O endereço fica `https://iplay-route.<subdominio>.workers.dev`. Adicione esse endereço em Firebase > Authentication > Configurações > Domínios autorizados.

A pasta `functions/` também permite publicar pelo Cloudflare Pages (saída `dist`), se preferir.

### 3. Primeiro acesso
1. Abra o endereço e entre com a conta Google do administrador.
2. As 30 localidades originais são gravadas automaticamente, sem alteração de coordenadas.
3. Em **Ajustes > Cópia de segurança > Importar do sistema anterior**, cole o texto exportado do arquivo HTML antigo (O.S., equipes e localidades criadas depois).
4. Em **Ajustes > Acesso**, autorize os e-mails da equipe.
5. A matriz de distâncias pela estrada é calculada sozinha em segundo plano (barra em **Ajustes**).

### Instalar como aplicativo (Windows)
No Chrome ou Edge, abra o endereço e clique no ícone de instalar na barra de endereço (ou menu > *Instalar iPlay Route*).
O sistema abre em janela própria e pode ficar ao lado do PlayTasks.

## Avisos com o sistema fechado (Web Push)

Prazos de tarefas e lembretes viram notificação no computador (e no celular com o app instalado) mesmo com o sistema fechado.
O agendador gratuito da Cloudflare (Cron Trigger, a cada minuto) confere o Firestore e envia pelo padrão Web Push dos navegadores; não há custo.

- Na hora do prazo sempre avisa; antes do prazo, 1 dia, 1 hora e/ou 15 min (cada pessoa escolhe em Tarefas > Configurações > Avisos).
- Atrasados voltam a avisar de hora em hora (8h às 18h, segunda a sábado). Às 8h chega o resumo do dia.
- A notificação fica na tela até a pessoa clicar e tem os botões **Concluir** e **Adiar 30 min**.
- As chaves VAPID são criadas sozinhas e guardadas no KV `FILES`; as assinaturas dos navegadores também ficam lá.

**Passo único do administrador:** o agendador precisa ler o Firestore com uma conta de serviço.
1. Firebase > ⚙ Configurações do projeto > Contas de serviço > **Gerar nova chave privada** (baixa um arquivo .json).
2. Cloudflare > Workers e Pages > iplay-route > Settings > Variables and Secrets > **Add**: tipo *Secret*, nome `FIREBASE_SA`, valor = todo o conteúdo do arquivo .json. Salve e apague o arquivo do computador.

## Uso diário
- **Rotas**: clique nas localidades (Shift + arrastar seleciona várias), cole a lista de O.S. do IXC ou use as O.S. pendentes; escolha as equipes; gere. Arraste as paradas para mudar a ordem ou passe uma parada para outra equipe. Salve para compartilhar o link e abrir no Google Maps.
- **Locais**: cadastro pelo clique direito no mapa, edição, arrastar o ponto, regiões, importação CSV (`nome;latitude;longitude`).
- **O.S.**: cadastro, filtros, importação CSV no formato antigo, exportação.
- **Equipes**: nome, cor, integrantes e ponto de partida.
- **Histórico**: rotas salvas por dia.
- **Ajustes**: tempo de atendimento por tipo de serviço, distâncias pela estrada, acesso, cópia de segurança.

## Manutenção
- **Cópia de segurança**: Ajustes > Baixar cópia (JSON). Recomendado uma vez por semana.
- **Novo usuário**: Ajustes > Acesso > Autorizar e-mail (só administradores).
- **Trocar o serviço de rotas** (ex.: OSRM próprio): no Cloudflare, defina `OSRM_URL` (ex.: `https://osrm.seudominio.com.br`). O aplicativo não muda.
- **Limites gratuitos**: Firebase 50 mil leituras e 20 mil gravações por dia; Cloudflare 100 mil chamadas de função por dia. Sem cartão cadastrado, nada é cobrado: ao atingir um limite o serviço para até o dia seguinte.

## Desenvolvimento
```bash
npm install
npm run dev        # modo local (sem Firebase) em http://localhost:5173
npm test           # testes: preservação das localidades, otimização, divisão, links
npm run build
```
Sem `firebaseConfig` preenchido, o app roda em **modo local** (dados no navegador, mesma chave `iplay_db` do arquivo antigo).

O arquivo original está em `legacy/iPlay_Route.html` e é usado pelos testes para provar que nenhuma coordenada mudou.
