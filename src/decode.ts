// Each dynamically imported ESM asset contains one base64-encoded binary.
export function decode({ default: text }: { default: string }) {
  const fromBase64 = (Uint8Array as { fromBase64?: (input: string) => Uint8Array<ArrayBuffer> })
    .fromBase64;
  if (fromBase64) return fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
