# Plano de melhorias do Oktavo

Atualizado em 24/12/2026. A ordem é a de prioridade: primeiro o que impede uma festa de dar certo, depois o que a deixa melhor.

## Feito nesta rodada (celular)

- **Primeira música com um toque:** o palco vazio sugere três músicas que todo mundo conhece.
- **Fila mais limpa:** as ações de cada música ficaram discretas, alinhadas sob o título.
- **Sua vez:** "Pular" deixou de competir com "Começar".
- **Plateia:** "Acender a luz" vem antes de "Testar microfone".
- **Avisos:** aparecem abaixo do cabeçalho, sem cobrir o nome e o código da sala.
- **Início:** o campo do código mostra um exemplo.

## Feito na rodada seguinte (ideias de outros apps de karaokê)

- **Aplausos contados:** as reações da plateia viram um total, mostrado com a nota e no celular de quem canta.
- **Prêmios da noite:** nota mais alta, mais aplaudido, dupla da noite e dono do palco, na TV e no celular.
- **Júri na TV:** o emblema de cada pessoa acende quando o voto dela chega.
- **Desafios:** quem vai cantar pode sortear um desafio, que aparece na TV e nos celulares.

## Feito depois (ideias de noites de karaokê e jogos de festa)

- **Bis:** se metade da plateia pede bis, a TV anuncia e quem cantou põe a música de volta na fila com um toque.
- **Sortear a dupla:** ao chamar para dueto, a sala pode escolher o par.
- **Lista da festa:** o resumo envia a lista do que foi cantado, com os links.

## Rede local e palcos por perto

- **Caminho da voz à vista:** o celular de quem canta mostra por onde a voz vai (direto pelo Wi-Fi, direto pela internet ou pelo servidor) e o atraso medido pela TV.
- **Palcos abertos neste Wi-Fi:** a página inicial lista os palcos abertos na mesma rede. O anfitrião pode esconder o seu.

## 1. Provar nos aparelhos de verdade

Tudo o que mede atraso e som foi feito com som simulado, neste Mac.

| O quê | Pronto quando |
|---|---|
| TV LG com a versão nova: voz, vídeo, botão "Aperte OK" | Uma música inteira sem corte, com o atraso registrado |
| Microfonia com o celular perto da TV e do computador | Sem apito a 1 metro; voz ainda alta a 2 metros |
| iPhone: tela acesa, volta de outra app, ligação no meio | O microfone retoma sozinho nos três casos |

## 2. Festa entre casas

| O quê | Por quê | Depende de |
|---|---|---|
| Chave TURN da Cloudflare | Sem ela, em 4G e em algumas redes a voz não chega | Criar a chave no painel |
| Dueto: reconhecer o retorno da voz do parceiro | Hoje cada microfone só se protege da própria voz | — |
| Enviar a voz uma vez só para três casas ou mais | Hoje o celular envia uma cópia por tela | Medir o atraso que isso soma |

## 3. Achar a música mais rápido

| O quê | Por quê | Depende de |
|---|---|---|
| Busca por nome dentro do Oktavo | Hoje a busca manda a pessoa ao YouTube para copiar o link; é o passo mais longo da festa | Chave da API do YouTube (gratuita, com cota diária) |
| Sugestões que entram direto na fila | Hoje a sugestão abre a busca | Lista conferida de vídeos de karaokê |
| "Cantar de novo" no resumo da festa | Repetir o que deu certo | — |

## 4. Palco mais vivo

- **Prêmios no cartaz da festa:** hoje o cartaz compartilhado só traz as notas.
- **Tema da noite:** o anfitrião escolhe um tema (anos 80, sofrência) que aparece na TV e guia as sugestões.
- **Plateia sem cantar:** quem só quer assistir entra como plateia, vota e reage, sem ocupar lugar na fila.
- **Batalha:** duas pessoas cantam a mesma música e a plateia escolhe.
- **Modo surpresa:** a música sorteada só aparece na hora de cantar.
- **Gravar o áudio da apresentação** para ouvir ou compartilhar depois (pede consentimento de quem canta).

## 5. Anfitrião e fila

- Reordenar a fila arrastando.
- Limite de músicas por pessoa, para festas grandes.
- Opção "só o anfitrião pula".

## 6. Alcance e acessibilidade

- Conferir com leitor de tela em celular real (VoiceOver e TalkBack).
- Instalar como app na tela inicial, com ícone próprio.
- Inglês e espanhol.

## 7. Saber onde as pessoas travam

Contar, sem identificar ninguém, quantas pessoas chegam à porta, entram, pedem música e ligam o microfone. Precisa de uma decisão sua sobre privacidade antes de existir.
