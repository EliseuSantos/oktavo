declare module "node-turn" {
  export default class Turn {
    constructor(options: { listeningPort: number; listeningIps: string[]; relayIps: string[]; authMech: string; credentials: Record<string, string> });
    start(): void;
    stop(): void;
  }
}
