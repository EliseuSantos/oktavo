FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile
COPY src ./src
COPY public ./public
RUN mkdir /dados && chown bun:bun /dados
USER bun
ENV PORT=4321 DADOS=/dados
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=3s CMD bun -e "fetch('http://localhost:4321/saude').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["bun", "src/server.ts"]
