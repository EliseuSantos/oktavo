# Oktavo: critério de pronto

O ciclo de melhorias termina quando tudo abaixo estiver marcado e testado localmente.

Premissas fixas: ser web, ser fácil, ser muito elegante e bonito. Framework, linguagem ou arquitetura só mudam onde a medição mostrar ganho real.
Condição para publicar: todos os itens das rodadas marcados e testados localmente.

## Rodada 1: a festa não quebra e o anfitrião tem controle
- [x] Reiniciar o servidor não derruba a festa
- [x] Aviso claro quando a conexão cai, e volta sozinha
- [ ] A tela da TV e do celular não apagam durante a festa (feito; falta confirmar em aparelho real)
- [x] Cada um reordena as próprias músicas; sem pedido repetido
- [x] Anfitrião passa o comando e tira pessoas; qualquer um troca o nome ou sai
- [x] "Já cantaram hoje" ajuda a escolher sem busca
- [x] Fim de festa com resumo
- [x] TV com margem segura de 5%

## Rodada 2: som e latência
Medido neste Mac, do pulso no microfone simulado até a saída de som (`bun run som`, `bun run carga`).
- [x] Mesma sala: 83 ms (era 95), 24 deles da saída de som do computador
- [x] Pelo servidor, quando não há ligação direta: 92 ms (era 177)
- [x] Casas diferentes: voz e música com 4 a 18 ms de diferença (era 41 a 57)
- [x] 8% de perda: 138 ms, voz inteira. Rede de 40 a 90 ms: 162 ms. Parada de 1,5 s: o atraso não acumula
- [x] Qualidade: voz baixa sobe, alta não estoura, vazamento da música não é aumentado, apito é cortado
- [x] O celular diz como está a ligação
- [x] 10 salas, 200 telas: 11% de CPU, 69 MB, 100% dos pacotes entregues
- [x] Página do celular: 28 KB compactados (eram 80), fora fontes e player do YouTube
- [ ] Repetir com celulares e casas de verdade (o microfone real soma atraso que a simulação não tem)

## Rodada 3: cantar junto
- [x] Dueto: convite, dois microfones, nota para a dupla
- [x] Teste automático do dueto, na mesma sala e em casas diferentes

## Sincronia do vídeo (`bun run sincronia`, `bun run youtube`)
Todos no mesmo ponto, seja qual for a hora em que entraram.
- [x] Início junto: o vídeo é preparado durante a contagem (era 10,3 s para alinhar, agora 0,1 s)
- [x] Entrar no meio: 3 a 4 s, contando o carregamento (era 8 a 10 s), mesmo com a hora do aparelho errada
- [x] Entrar durante a pausa: fica parado no mesmo quadro (antes tocava sozinho)
- [x] Vídeo travado ou parado pelo celular: volta sozinho ao ponto (antes não voltava)
- [x] Trocar de tela não faz a festa pular; sem ninguém assistindo, a música espera
- [x] Player real do YouTube, três telas: até 16 ms de diferença
- [x] Anúncio ou travamento (simulado): na tela de quem canta, as outras esperam; em outra tela, só ela se realinha
- [ ] Conferir com um anúncio de verdade e em celulares reais

## Rodada 4: revisão final (`bun run telas`)
- [x] Textos revisados
- [x] axe (WCAG 2.2 AA) sem achados em 77 combinações de tela e tamanho; teclado com foco visível
- [x] TV em 720p, 1080p, 4K e em pé; celular de 320 px a notebook
- [x] Revisão do servidor: limites por endereço, códigos chutados, freio de mensagens, política de conteúdo (CSP)
- [x] Tudo repetido depois das mudanças: regras, festa, dueto, som, sincronia, carga e YouTube real
- [ ] Leitor de tela e celulares reais

## Etapa final: publicado no lab-vps
- [x] Mesmo caminho dos outros apps: container no Terraform, túnel `work`, DNS na Cloudflare
- [x] https://oktavo.eliseu.dev, com https, dados em volume e limites de abuso
- [x] Fluxo repetido no endereço público: três telas no YouTube real, dueto, voz direta e pelo servidor, reinício no meio da música

## Rodada 6: palco de veludo
- [x] Design system refeito do zero: tokens, componentes, ícones e movimento em uma folha só
- [x] Cortina que emoldura a espera, fecha na chamada e abre sobre o vídeo, a 60 quadros por segundo com processador 4× mais lento
- [x] Nota que sobe do zero, lâmpadas que acendem a cada voto, fila que desliza ao mudar de ordem
- [x] 77 combinações de tela e tamanho sem achados de acessibilidade

## Rodada 7: identidade, plateia e volta ao palco
- [x] Emblema por pessoa, com cor própria: sala, fila, chamada, voz, reações, nota e cartaz
- [x] Entrada em cena: o emblema voa até o centro, dois refletores se encontram nele, o nome sobe letra por letra
- [x] Fita de voz: uma faixa por microfone, na cor de quem canta; no dueto as duas se cruzam
- [x] Luz da plateia: o celular vira uma vela e acende um ponto na TV, também para quem está longe
- [x] Pétalas para nota a partir de 3,5; barra fina com o andamento da música na TV
- [x] Cartaz para compartilhar, de quem cantou e da festa, desenhado no aparelho
- [x] Ideias de música por tema, com sorteio
- [x] Recarregar não tira ninguém: TV e celular voltam sozinhos, com microfone, luz, voto e vez (`bun run e2e recarregar`)
- [x] Som bloqueado depois de recarregar: a TV segue muda e qualquer tecla liga o som (`SOM_BLOQUEADO=1 bun testes/e2e.ts somBloqueado`)
- [x] 87 combinações de tela e tamanho sem achados de acessibilidade; 60 quadros por segundo com processador 4× mais lento
- [ ] Recarregar cantando em iPhone real (o Safari pode pedir a permissão do microfone de novo)

## Rodada 8: Safari do iPhone (simulador, `bun testes/iphone.ts`)
- [x] O toque libera o som: no Safari só o fim do toque conta, e a tela usava o começo
- [x] A fita e a mensagem seguem a voz mesmo com a medição parada no aparelho; um toque religa depois de recarregar
- [x] Voz ouvida também com o iPhone no silencioso (`audioSession`), a confirmar em aparelho
- [x] Vídeo de quem canta preso: a festa espera 25 s e segue; quando ele volta, alcança as outras telas
- [x] Tudo cabe com a barra do Safari: palco menor, Pausar e Pular antes dos volumes, "Onde você está?" logo abaixo do nome
- [x] Página volta ao topo depois do teclado; recusa do microfone diz como resolver
- [ ] Vídeo do YouTube e microfone de verdade em iPhone real

## Rodada 9: segunda passada no iPhone e vídeo
- [x] Dueto, convite, fila, cartaz e compartilhar percorridos no Safari do simulador
- [x] Os dois emblemas do dueto cabem na cortina do celular; diálogos sem falso botão principal
- [x] A nota anterior não cobre mais o começo da música, e o próximo entra em cena só depois dela (`bun testes/e2e.ts nota`)
- [x] Reações sobem pelos lados da TV, longe do meio da letra
- [x] Vídeo de apresentação com telas reais (`video/oktavo.mp4`)

Depende do Eliseu: chave do YouTube, celulares reais, domínio e marca.
