# Oktavo (nome provisório)

Karaokê em grupo: a TV é o palco e cada pessoa participa pelo celular.

## Rodar

```bash
bun install
bun run dev
```

Abra `http://localhost:8787/tv`. O celular só libera o microfone em `https` ou em `localhost`; para cantar por outro aparelho é preciso publicar.

## Como funciona

- Quem entra primeiro comanda a festa (pausar, pular, tirar músicas). Se sair por 1 minuto, o comando passa adiante.
- A fila anda por rodadas: todos cantam uma vez antes de alguém repetir.
- No fim de cada música a plateia dá nota de 1 a 5, e a TV mostra a média.
- Cinco reações (Fogo, Amei, Arrasou, Ri, Bis) sobem na TV com o nome de quem mandou. No celular de quem canta, as barras seguem a voz e um texto confirma se a TV está ouvindo.
- Dá para testar o microfone antes da vez; ele só vai ao ar quando a vez chega.
- No celular há três abas: Palco, Músicas e Fila. "Suas músicas" guarda no aparelho o que a pessoa já cantou.
- Depois da votação, a TV revela a nota em tela cheia e mostra as três melhores médias.
- Cada sala é um Durable Object com o próprio armazenamento: publicar uma versão nova não encerra as festas. Salas sem uso se apagam sozinhas.
- Quem comanda pode passar o comando, tirar pessoas e encerrar a festa, com resumo na TV e no celular.

**Recarregar ou fechar a aba:** TV e celular guardam a festa no aparelho por 6 horas e voltam sozinhos ao recarregar. Quem cai tem 6 segundos (`GRACE_MS`) antes de contar como ausente. Se o navegador bloquear o som, a TV segue muda até alguém tocar na tela ou apertar uma tecla.

## Microfone e festa à distância

- Na sua vez, toque em **Ligar microfone**. A voz vai direto do celular para cada tela (WebRTC) e fecha sozinha no fim da vez.
- **O microfone exige `https`.** Em `http://192.168…` o navegador do celular não libera. Em `localhost` funciona.
- Outra casa pode abrir uma TV (início, código, "Usar este aparelho como TV da sala") ou ver tudo no próprio celular.
- A tela de quem canta dita o tempo. As outras atrasam o vídeo para a voz chegar junto; os botões "Atrasar/Adiantar música" fazem o ajuste fino.
- Quem canta com o vídeo no próprio celular deve usar fone.
- Quem está no palco (e o anfitrião) regula os volumes da voz e da música, que valem para todas as telas.
- Limite de 20 telas por sala, porque o celular envia a voz para cada uma.
- Na mesma sala a voz vai em pacotes de 10 ms, comprimidos 4×, cada um com uma cópia do anterior para cobrir perdas. Para outras casas vai em Opus a 96 kbps.
- Celular perto do alto-falante: `loop-guard.ts` estima quanto do som volta para o microfone, limita o volume da voz antes do apito e cala o eco nas pausas. Longe do alto-falante, a voz não muda.
- Se a ligação direta não fechar (redes diferentes, 4G), a voz passa pelo Cloudflare TURN. Sem as chaves dele, só funciona a ligação direta.

## Tamanhos de tela

- Celular em pé: abas embaixo. Celular deitado: vídeo ao lado dos controles, reações e abas em uma linha.
- A partir de 900 px: palco, músicas e fila lado a lado, sem abas.
- TV: textos seguem a largura e a altura da tela; os botões somem após 4 s sem uso.
- Animações respeitam a opção "reduzir movimento" do aparelho.

## Palcos por perto e caminho da voz

- A página inicial mostra os **palcos abertos neste Wi-Fi**: quem está na mesma rede da TV entra sem digitar o código. Quem comanda a festa pode esconder o palco (aba Fila).
- Dois aparelhos contam como "mesma rede" quando saem para a internet pelo mesmo endereço. Se o celular usa IPv6 e a TV IPv4, o palco pode não aparecer; o código e o QR sempre funcionam.
- No celular de quem canta, o texto do microfone diz por onde a voz vai (direto pelo Wi-Fi, direto pela internet ou pelo servidor) e o atraso que a TV mediu.

## Para contribuir

Veja [CONTRIBUTING.md](CONTRIBUTING.md), [CLAUDE.md](CLAUDE.md) (estrutura e convenções) e [docs/LEARNINGS.md](docs/LEARNINGS.md) (o que aprendemos sobre atraso, microfonia, sincronia e TVs antigas). As receitas para agentes ficam em `.claude/skills/`.

## Configuração

Tudo é opcional e vai como segredo do Worker (`wrangler secret put NOME`):

- `YOUTUBE_API_KEY`: busca por nome no celular. Sem ela, as músicas entram por link.
- `TURN_KEY_ID` e `TURN_KEY_API_TOKEN`: caminho reserva da voz.

## Testes

- `bun run check`: tipos, regras, salas num Worker de verdade e tratamento da voz.
- `bun run build` antes dos testes abaixo, que usam o Chrome instalado, com microfone e player simulados. As fotos vão para a pasta de `SHOTS`.
- `bun run e2e`: festa completa; aceita um cenário (`party`, `host`, `duet`, `homes`, `photo`, `score`, `prizes`, `nearby`, `quick`, `restart`, `reload`, `stuck`). `BLOCK_SOUND=1 bun tests/e2e.ts blockedSound` imita a TV que bloqueia som.
- `bun tests/sound.ts`: atraso da voz direta, pelo TURN e com perda.
- `bun tests/sync.ts`: todos no mesmo ponto do vídeo, com aparelhos lentos, hora errada, anúncio e pausa.
- `bun tests/screens.ts`: acessibilidade e tamanhos de tela. `bun tests/motion.ts`: fluidez.
- `bun tests/perf.ts`: abertura, processador durante a música e fila da voz em redes simuladas (`load`, `song`, `queue`).
- `bun tests/youtube.ts`: sincronia com o player real (precisa de internet).

## Código

- `shared/protocol.ts`: mensagens entre telas e servidor.
- `worker/party.ts`: regras da festa. `worker/room.ts`: a sala (Durable Object). `worker/index.ts`: rotas.
- `web/src/tv`, `web/src/phone`, `web/src/home`: telas em Svelte 5.
- `web/src/lib/audio`: microfone, pacotes, fila e tratamento da voz. `web/src/lib/stage`: vídeo sincronizado e vozes recebidas.

## Design

O tema é um palco de veludo. Tudo parte dos tokens no começo de [web/src/styles/app.css](web/src/styles/app.css).

- **Cor:** `--night` e `--wine` são a sala, `--velvet` a cortina, `--light` o texto e o foco, `--ember` só a ação principal.
- **Letra:** Bodoni Moda itálica para nomes, títulos e números; Familjen Grotesk para o resto.
- **Botões:** um `.primary` por tela; os outros usam `--veil`.
- **Movimento:** `--tap` para resposta, `--step` para entradas, `--scene` para a cortina. Só `transform` e `opacity` se movem, e "reduzir movimento" desliga tudo.
- **Emblemas:** `BADGES` em `web/src/lib/ui/badges.ts` tem os 12 desenhos e a cor de cada um. Essa cor identifica a pessoa na voz, na luz da plateia e nas reações.
- **Cartaz:** `web/src/phone/poster.ts` desenha a imagem no próprio aparelho; nada é enviado ao servidor.
- **Cortina:** `data-phase` no `body` decide se ela emoldura, fecha ou abre. `bun tests/motion.ts` mede a fluidez.

## Vídeo de apresentação
O resultado é `video/oktavo.mp4`. Para refazer, com `P` sendo uma pasta temporária (precisa de ffmpeg, numpy e scipy):
```
python3 video/trilha.py $P/bruta.wav && ffmpeg -y -i $P/bruta.wav -af loudnorm=I=-15:TP=-1.2:LRA=11 -ar 48000 $P/trilha.wav
bun video/gravar.ts $P
bun video/montar.ts $P video/oktavo.mp4
```
`gravar.ts` grava a versão anterior, da branch `main`. Ele faz uma festa de verdade no Chrome com quatro câmeras; só o clipe, os nomes das músicas e as vozes são simulados. Letra, melodia e desenho do clipe são originais (`musica.json`, `clipe.js`). `montar.html` guarda o roteiro: tempos, posições e frases. `--provas 5,20` gera quadros soltos.

`VARIANTE=blackbird` em `gravar.ts` troca a música da festa por "Blackbird", com clipe sem letra; `TRILHA=arquivo.wav` em `montar.ts` escolhe o áudio, e `trilha.py saida.wav --so-efeitos` gera só aplausos e cortina. O resultado, `video/oktavo-blackbird.mp4`, usa uma gravação comercial: é para uso particular, a menos que haja licença.

## Publicação

No ar em https://oktavo.eliseu.dev, com `bun run build && wrangler deploy` (depois de `wrangler login`).

- Conferir depois de publicar: `ADDRESS=https://oktavo.eliseu.dev bun tests/live.ts` e `ADDRESS=… bun tests/youtube.ts`.
- A rota em `wrangler.jsonc` fica na frente do servidor anterior (branch `main`), que segue ligado: remover a rota traz a versão antiga de volta.

## TVs e fotos

- O navegador da TV LG testada é o Chrome 87: `web/public/boot.js` completa o que falta e envia os erros da página ao registro do Worker.
- Se a TV bloqueia vídeo com som, o palco começa mudo e pede OK no controle. Cada tela também registra por que o vídeo parou e por qual caminho a voz chegou.
- A foto é reduzida a 320 px no celular, fica no armazenamento da sala e some com a pessoa ou a sala.
