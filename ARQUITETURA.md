# Próxima arquitetura: Svelte e Cloudflare

Ainda não implementada. O que está no ar é o servidor em Bun com telas em JS puro.

| Parte | Hoje | Destino | Por quê |
|---|---|---|---|
| Telas | HTML e JS sem build | Svelte 5 + Vite, com alvo Chrome 87 | Componentes, estado reativo e pouco JS; a TV LG testada usa Chrome 87 |
| Arquivos | Servidor próprio | Workers Static Assets, com nome por conteúdo | Sem mistura de versões, perto de quem abre |
| Sala | Memória e JSON em disco | Um Durable Object por sala, com SQLite e WebSocket com hibernação | Um só lugar decide a ordem da festa; sobrevive a reinícios |
| Prazos (chamada, votação) | `setTimeout` | Alarmes do Durable Object | O objeto pode dormir sem perder o prazo |
| Voz na mesma sala | WebRTC direto | WebRTC direto, pela rede local | É o menor atraso possível; nada na nuvem ganha disso |
| Voz sem ligação direta | Pacotes pelo nosso WebSocket | Cloudflare TURN | Mantém Opus e correção de perda do WebRTC |
| Voz para muitas casas | O celular envia uma cópia por tela | Cloudflare Realtime SFU | O celular envia uma vez só |
| Fotos | Disco | R2 ou o SQLite da sala | Somem com a sala |
| Vídeo | Player do YouTube | Player do YouTube | O Cloudflare Stream só serve vídeos nossos; não pode copiar os do YouTube |

## Ordem

1. `src/sala.ts` (regras, sem rede) vai como está para o Durable Object, com os testes que já tem.
2. Worker + Durable Object com o mesmo protocolo; as telas atuais continuam funcionando.
3. TURN no lugar da reserva; medir o atraso antes e depois com `testes/som.ts`.
4. Telas em Svelte, uma por vez: início, celular, TV. `testes/e2e.ts` e `testes/telas.ts` valem para as duas versões.
5. SFU quando houver três ou mais telas.
6. Trocar o endereço só depois de TV e celulares reais aprovarem.
