# Arquitetura: Svelte e Cloudflare

Implementada nesta branch e testada no Mac. Falta publicar e provar em TV e iPhone de verdade. No ar ainda está o servidor em Bun.

| Parte | Hoje | Destino | Por quê |
|---|---|---|---|
| Telas | HTML e JS sem build | Svelte 5 + Vite, com alvo Chrome 87 | Componentes, estado reativo e pouco JS; a TV LG testada usa Chrome 87 |
| Arquivos | Servidor próprio | Workers Static Assets, com nome por conteúdo | Sem mistura de versões, perto de quem abre |
| Sala | Memória e JSON em disco | Um Durable Object por sala, com SQLite e WebSocket com hibernação | Um só lugar decide a ordem da festa; sobrevive a reinícios |
| Prazos (chamada, votação) | `setTimeout` | Alarmes do Durable Object | O objeto pode dormir sem perder o prazo |
| Voz na mesma sala | WebRTC direto | WebRTC direto, pela rede local | É o menor atraso possível; nada na nuvem ganha disso |
| Voz sem ligação direta | Pacotes pelo nosso WebSocket | Cloudflare TURN | Mantém Opus e correção de perda do WebRTC |
| Voz para muitas casas | O celular envia uma cópia por tela | Cloudflare Realtime SFU | O celular envia uma vez só |
| Fotos | Disco | Armazenamento da sala | Somem com a sala |
| Vídeo | Player do YouTube | Player do YouTube | O Cloudflare Stream só serve vídeos nossos; não pode copiar os do YouTube |

## Voz: o que a pesquisa decidiu

- **Mesma sala:** o que custa é a quantidade de pacotes e o jitter do Wi-Fi, não o tamanho. Opus ou WASM economizariam menos de 0,1 ms de ar e somariam atraso de codec. Ficou ADPCM (4:1, sem atraso) em pacotes de 10 ms com cópia do anterior.
- **Por que não som cru:** com 8% de perda e 60 ms de atraso, o controle de tráfego do canal de dados segurava 97 KB/s e metade da voz sumia. Com ADPCM, cópia e pacotes alternados sob pressão, a perda foi de 53% para 5%.
- **Outras casas:** Opus a 96 kbps, pacotes de 10 ms, sem FEC interno (ele puxa o Opus para o modo de fala) e sem corte de silêncio.
- **WASM:** não vale agora. O tratamento da voz já cabe com folga em JavaScript, e a TV testada (Chrome 87) não tem SIMD em WASM (só a partir do Chrome 91).
- **Durable Objects não levam voz:** na América do Sul eles costumam nascer nos EUA. Servem para o estado da festa e para apresentar os aparelhos.

## Falta

1. Entrar na conta da Cloudflare, criar a chave TURN e publicar num endereço de teste.
2. Medir na TV LG e no iPhone; só então trocar o endereço.
3. SFU quando houver três ou mais casas, para o celular enviar a voz uma vez só. Medir antes o atraso que ela soma.
