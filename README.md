# Oktavo (nome provisório)

Karaokê em grupo: a TV é o palco e cada pessoa participa pelo celular.

## Rodar

```bash
bun install
bun run dev
```

Abra `http://localhost:4321/tv` na tela grande e leia o QR com celulares na mesma rede Wi-Fi.

## Como funciona

- Quem entra primeiro comanda a festa (pausar, pular, tirar músicas). Se sair por 1 minuto, o comando passa adiante.
- A fila anda por rodadas: todos cantam uma vez antes de alguém repetir.
- No fim de cada música a plateia dá nota de 1 a 5, e a TV mostra a média.
- Cinco reações (Fogo, Amei, Arrasou, Ri, Bis) sobem na TV com o nome de quem mandou. No celular de quem canta, as barras seguem a voz e um texto confirma se a TV está ouvindo.
- Dá para testar o microfone antes da vez; ele só vai ao ar quando a vez chega.
- No celular há três abas: Palco, Músicas e Fila. "Suas músicas" guarda no aparelho o que a pessoa já cantou.
- Depois da votação, a TV revela a nota em tela cheia e mostra as três melhores médias.
- As salas ficam gravadas em `dados/` (ou na pasta de `DADOS`): reiniciar o servidor não encerra as festas. O arquivo tem chaves de acesso; não compartilhe.
- Quem comanda pode passar o comando, tirar pessoas e encerrar a festa, com resumo na TV e no celular.

**Recarregar ou fechar a aba:** TV e celular guardam a festa no aparelho por 6 horas e voltam sozinhos ao recarregar. Quem cai tem 6 segundos (`GRACA_MS`) antes de contar como ausente. Se o navegador bloquear o som, a TV segue muda até alguém tocar na tela ou apertar uma tecla.

## Microfone e festa à distância

- Na sua vez, toque em **Ligar microfone**. A voz vai direto do celular para cada tela (WebRTC) e fecha sozinha no fim da vez.
- **O microfone exige `https`.** Em `http://192.168…` o navegador do celular não libera. Em `localhost` funciona.
- Outra casa pode abrir uma TV (início, código, "Usar este aparelho como TV da sala") ou ver tudo no próprio celular.
- A tela de quem canta dita o tempo. As outras atrasam o vídeo para a voz chegar junto; os botões "Atrasar/Adiantar música" fazem o ajuste fino.
- Quem canta com o vídeo no próprio celular deve usar fone.
- Quem está no palco (e o anfitrião) regula os volumes da voz e da música, que valem para todas as telas.
- Limite de 20 telas por sala, porque o celular envia a voz para cada uma.
- Se a ligação direta não fechar (redes diferentes, 4G), a voz passa pelo próprio servidor, com mais atraso (cerca de 10 ms no teste local, mais a distância até o servidor) e cerca de 200 kbps por tela. Um servidor TURN é opcional: `TURN_URL` e `TURN_SECRET`.
- O servidor registra linhas `voz …` no log quando a ligação direta fecha ou falha.

## Tamanhos de tela

- Celular em pé: abas embaixo. Celular deitado: vídeo ao lado dos controles, reações e abas em uma linha.
- A partir de 900 px: palco, músicas e fila lado a lado, sem abas.
- TV: textos seguem a largura e a altura da tela; os botões somem após 4 s sem uso.
- Animações respeitam a opção "reduzir movimento" do aparelho.

## Configuração

Copie `.env.example` para `.env`. Com `YOUTUBE_API_KEY` a busca por nome aparece no celular; sem ela, as músicas entram por link. Em produção, defina `PUBLIC_URL`.

## Testes

- `bun test`: regras e servidor.
- `bun run e2e`: festa completa no Chrome instalado, com microfone e player simulados. As fotos vão para a pasta de `FOTOS`.

- `bun run som`: atraso da voz e sincronia com a música, com rede boa e ruim.
- `bun run sincronia`: todos no mesmo ponto do vídeo, com aparelhos lentos, hora errada, pausa e troca de tela.
- `bun run youtube`: a mesma ideia com o player real (precisa de internet).
- `bun testes/iphone.ts`: abre o Oktavo local no Safari do simulador de iPhone, com um tom no lugar do microfone, e deixa comandar a página pelo terminal. O player do YouTube não carrega no simulador; vídeo no iPhone só se confirma em aparelho.
- `bun run carga`: 10 salas com 20 telas cada.

O plano de melhorias está em `PRODUTO.md`.

## Código

- `src/sala.ts`: regras da festa (testes em `sala.test.ts`)
- `src/server.ts`: HTTP, WebSocket e QR
- `src/youtube.ts`: links, títulos e busca
- `public/palco.js`: vídeo sincronizado e voz recebida; `public/mic.js`: voz enviada
- `public/`: telas, em HTML, CSS e JS sem build

## Design

O tema é um palco de veludo. Tudo parte dos tokens no começo de [public/estilo.css](public/estilo.css).

- **Cor:** `--noite` e `--vinho` são a sala, `--veludo` a cortina, `--luz` o texto e o foco, `--brasa` só a ação principal.
- **Letra:** Bodoni Moda itálica para nomes, títulos e números; Familjen Grotesk para o resto.
- **Botões:** um `.forte` por tela; os outros usam `--veu`.
- **Movimento:** `--toque` para resposta, `--passo` para entradas, `--cena` para a cortina. Só `transform` e `opacity` se movem, e "reduzir movimento" desliga tudo.
- **Emblemas:** `SELOS` em `public/comum.js` tem os 12 desenhos e a cor de cada um. Essa cor identifica a pessoa na voz, na luz da plateia e nas reações.
- **Cartaz:** `public/cartaz.js` desenha a imagem no próprio aparelho; nada é enviado ao servidor.
- **Cortina:** `data-fase` no `body` decide se ela emoldura, fecha ou abre. `bun run movimento` mede a fluidez.

## Vídeo de apresentação
O resultado é `video/oktavo.mp4`. Para refazer, com `P` sendo uma pasta temporária (precisa de ffmpeg, numpy e scipy):
```
python3 video/trilha.py $P/bruta.wav && ffmpeg -y -i $P/bruta.wav -af loudnorm=I=-15:TP=-1.2:LRA=11 -ar 48000 $P/trilha.wav
bun video/gravar.ts $P
bun video/montar.ts $P video/oktavo.mp4
```
`gravar.ts` faz uma festa de verdade no Chrome com quatro câmeras; só o clipe, os nomes das músicas e as vozes são simulados. Letra, melodia e desenho do clipe são originais (`musica.json`, `clipe.js`). `montar.html` guarda o roteiro: tempos, posições e frases. `--provas 5,20` gera quadros soltos.

`VARIANTE=blackbird` em `gravar.ts` troca a música da festa por "Blackbird", com clipe sem letra; `TRILHA=arquivo.wav` em `montar.ts` escolhe o áudio, e `trilha.py saida.wav --so-efeitos` gera só aplausos e cortina. O resultado, `video/oktavo-blackbird.mp4`, usa uma gravação comercial: é para uso particular, a menos que haja licença.

## Publicação

No ar em https://oktavo.eliseu.dev. O `Dockerfile` monta a imagem; as festas em andamento sobrevivem à troca de versão.

- Conferir depois de publicar: `ENDERECO=https://oktavo.eliseu.dev bun testes/publico.ts`.
- Variáveis: `PUBLIC_URL`, `CONFIAR_PROXY`, `DADOS`, `YOUTUBE_API_KEY`, `TURN_URL` e `TURN_SECRET`, `CONEXOES_POR_IP`, `DIAGNOSTICO`.

## TVs e fotos

- O navegador da TV LG testada é o Chrome 87: `public/base.js` completa o que falta e envia os erros da página ao registro do servidor (`docker logs oktavo`).
- Se a TV bloqueia vídeo com som, o palco começa mudo e pede OK no controle. Cada tela também registra por que o vídeo parou e por qual caminho a voz chegou.
- A foto é reduzida a 320 px no celular, fica em `dados/fotos` e some com a pessoa ou a sala.
