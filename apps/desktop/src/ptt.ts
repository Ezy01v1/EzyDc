const SPECIAL_KEYS: Record<string, number> = {
  Space: 0x20, Tab: 0x09, Enter: 0x0d, Backspace: 0x08,
  ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
  Insert: 0x2d, Delete: 0x2e, PageUp: 0x21, PageDown: 0x22, Home: 0x24, End: 0x23,
  ControlLeft: 0xa2, ControlRight: 0xa3, ShiftLeft: 0xa0, ShiftRight: 0xa1, AltLeft: 0xa4, AltRight: 0xa5,
  CapsLock: 0x14, ScrollLock: 0x91, Pause: 0x13,
  Backquote: 0xc0, Minus: 0xbd, Equal: 0xbb, BracketLeft: 0xdb, BracketRight: 0xdd,
  Backslash: 0xdc, Semicolon: 0xba, Quote: 0xde, Comma: 0xbc, Period: 0xbe, Slash: 0xbf,
  NumpadMultiply: 0x6a, NumpadAdd: 0x6b, NumpadSubtract: 0x6d, NumpadDecimal: 0x6e, NumpadDivide: 0x6f,
};

export function virtualKey(code: unknown): number | undefined {
  if (typeof code !== 'string' || code.length > 24) return undefined;
  if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
  if (/^Digit\d$/.test(code)) return code.charCodeAt(5);
  if (/^Numpad\d$/.test(code)) return 0x60 + Number(code[6]);
  if (/^F(?:[1-9]|1\d|2[0-4])$/.test(code)) return 0x6f + Number(code.slice(1));
  return Object.hasOwn(SPECIAL_KEYS, code) ? SPECIAL_KEYS[code] : undefined;
}
