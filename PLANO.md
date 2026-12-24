# Plano de melhorias do Oktavo

Atualizado em 24/12/2026. A ordem é a de prioridade: primeiro o que impede uma festa de dar certo, depois o que a deixa melhor.

## Feito nesta rodada (celular)

- **Primeira música com um toque:** o palco vazio sugere três músicas que todo mundo conhece.
- **Fila mais limpa:** as ações de cada música ficaram discretas, alinhadas sob o título.
- **Sua vez:** "Pular" deixou de competir com "Começar".
- **Plateia:** "Acender a luz" vem antes de "Testar microfone".
- **Avisos:** aparecem abaixo do cabeçalho, sem cobrir o nome e o código da sala.
- **Início:** o campo do código mostra um exemplo.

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

- **Votação na TV:** mostrar o emblema de quem já votou, no lugar dos pontos.
- **Reações no celular de quem canta:** hoje ele só lê uma frase sobre a plateia.
- **Contagem 3, 2, 1 na TV** antes de o vídeo começar, para quem canta respirar.
- **Resumo da festa:** destaques como "mais aplaudido" e "dupla da noite", além da média.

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
