import { createHash } from 'node:crypto';

export const AGENT_MEMORY_EMBEDDING_DIMENSIONS = 1536;

export function createLocalHashEmbedding(text: string): number[] {
  const vector = Array.from({ length: AGENT_MEMORY_EMBEDDING_DIMENSIONS }, () => 0);
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? [];
  for (const token of tokens) {
    const digest = createHash('sha256').update(token).digest();
    const index = digest.readUInt16BE(0) % AGENT_MEMORY_EMBEDDING_DIMENSIONS;
    const sign = (digest[2] & 1) === 1 ? 1 : -1;
    vector[index] += sign * (1 + Math.log1p(token.length));
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / norm).toFixed(6)));
}

export function vectorToPgVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}
