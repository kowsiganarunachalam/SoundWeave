export class ServerClock {
  private offsetMs = 0;
  private samples: number[] = [];
  update(sentAt: number, serverTime: number, receivedAt = Date.now()) {
    const midpoint = (sentAt + receivedAt) / 2;
    this.samples.push(serverTime - midpoint);
    if (this.samples.length > 9) this.samples.shift();
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.offsetMs = sorted[Math.floor(sorted.length / 2)] ?? 0;
  }
  nowServerMs() { return Date.now() + this.offsetMs; }
  get offset() { return this.offsetMs; }
}
