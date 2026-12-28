declare module "sharp" {
  type SharpLike = {
    rotate(): SharpLike;
    jpeg(options?: Record<string, unknown>): SharpLike;
    resize(options?: Record<string, unknown>): SharpLike;
    metadata(): Promise<{ format?: string; width?: number; height?: number }>;
    toBuffer(): Promise<Buffer>;
  };

  export default function sharp(input: Buffer | Uint8Array, options?: { limitInputPixels?: number; animated?: boolean }): SharpLike;
}
