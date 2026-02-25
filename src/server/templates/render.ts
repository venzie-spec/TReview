const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function renderTemplate(template: string, vars: Record<string, string | number | null | undefined>) {
  return template.replace(re, (_m, key: string) => {
    const val = vars[key];
    return val === null || val === undefined ? "" : String(val);
  });
}

