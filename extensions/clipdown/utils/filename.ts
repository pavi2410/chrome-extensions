// Turns a page title into a filename base that is valid on Windows, macOS and Linux
export function toFilename(title: string): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*~]|\p{C}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '');
  // 60 code points stays under the 255-byte filename limit even at 4 bytes each
  return Array.from(cleaned).slice(0, 60).join('').replace(/[. ]+$/, '') || 'clip';
}
