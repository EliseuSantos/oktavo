export const formatScore = (n: number) => n.toFixed(1).replace(".", ",");
export const songsSung = (n: number) => (n === 1 ? "1 música cantada" : `${n} músicas cantadas`);
/** m:ss */
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
