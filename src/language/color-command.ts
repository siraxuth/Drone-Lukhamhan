/** Only edit literal RGB calls. Expressions stay as editable C++ without guessing their value. */
export function ledColorCommand(source: string) {
  const match =
    /^((?:(?:drone\s*\.\s*|pArduino\s*->\s*))?ledColor\s*\(\s*(?:(PORT[1-6]|[1-6])\s*,\s*)?)(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(\s*\)\s*;)$/.exec(
      source,
    );
  if (!match) return null;
  const rgb = match.slice(3, 6).map(Number);
  if (rgb.some((n) => n > 255)) return null;
  return {
    hex: '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join(''),
    apply(hex: string) {
      if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error('สีไม่ถูกต้อง');
      const values = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return match[1] + values.join(', ') + match[6];
    },
  };
}
