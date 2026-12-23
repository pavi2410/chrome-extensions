// JSON strings are valid YAML double-quoted scalars, so this escapes quotes, backslashes and newlines
export function formatFrontMatter(fields: Record<string, string>): string {
  const lines = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return ['---', ...lines, '---'].join('\n');
}

function parseValue(raw: string): string {
  if (raw.startsWith('"')) {
    try {
      return String(JSON.parse(raw));
    } catch {
      // Site-authored YAML may use escapes JSON does not support
    }
  }
  return raw.replace(/^"|"$/g, '');
}

export function parseFrontMatter(md: string): { fields: Record<string, string>; body: string } | null {
  if (!md.startsWith('---')) return null;
  const end = md.indexOf('\n---', 3);
  if (end === -1) return null;
  const block = md.slice(4, end);
  const body = md.slice(end + 4).replace(/^\n/, '');
  const fields: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const value = parseValue(line.slice(colon + 1).trim());
    if (key) fields[key] = value;
  }
  return { fields, body };
}
