export function amrNbDuration(bytes: Uint8Array): number {
  if (String.fromCharCode(...bytes.slice(0, 6)) !== "#!AMR\n") throw new Error("此语音格式暂不支持，请在麦芽田查看");
  const sizes = [13, 14, 16, 18, 20, 21, 27, 32, 6, 0, 0, 0, 0, 0, 0, 1];
  let position = 6; let frames = 0;
  while (position < bytes.length) {
    const size = sizes[(bytes[position] >> 3) & 15];
    if (!size || position + size > bytes.length) throw new Error("语音文件不完整，请重新加载");
    position += size;
    if (++frames > 9000) throw new Error("语音超过 3 分钟，请在麦芽田查看");
  }
  if (!frames) throw new Error("语音内容为空");
  return frames * 0.02;
}

export function voicePcmToWav(samples: Float32Array, sampleRate = 8000): ArrayBuffer {
  if (!samples.length || samples.length > sampleRate * 180) throw new Error("语音长度不受支持");
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, "RIFF"); view.setUint32(4, buffer.byteLength - 8, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
    view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return buffer;
}

export async function prepareVoiceBlob(blob: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const header = String.fromCharCode(...bytes.slice(0, 9));
  if (header.startsWith("#!AMR")) {
    amrNbDuration(bytes); // Bound decoder memory before executing the codec.
    const { default: Decoder } = await import("benz-amr-recorder");
    const decoder = new Decoder();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const samples = await Promise.race([
        decoder.decodeAMRAsync(bytes),
        new Promise<Float32Array>((_, reject) => { timer = setTimeout(() => reject(new Error("语音解码超时，请重试或在麦芽田查看")), 15000); }),
      ]);
      if (!(samples instanceof Float32Array) || !samples.length) throw new Error("语音内容无法解码，请在麦芽田查看");
      return new Blob([voicePcmToWav(samples)], { type: "audio/wav" });
    } finally {
      if (timer) clearTimeout(timer);
      // Decode-only calls self-terminate their worker. The library's recorder destroy()
      // assumes an audio source was created, which is not true for this decode-only path.
    }
  }
  return blob;
}
