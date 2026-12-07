/**
 * Attack-payload corpus (SPEC §11.6, NFR-8). Every entry is run against every user-controlled
 * field of the exported page. Passing means this corpus is neutralized; it is not a proof
 * against every possible attack.
 */
export const PAYLOADS: readonly string[] = [
  // markup injection
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<svg onload=alert(1)>',
  // attribute breakout
  '" onmouseover="alert(1)',
  "' autofocus onfocus='alert(1)",
  // context breakout
  '</title><script>alert(1)</script>',
  '</style><script>alert(1)</script>',
  // dangerous URLs
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  '  javascript:alert(1)',
  'java\tscript:alert(1)',
  '&#106;avascript:alert(1)',
  '%6Aavascript:alert(1)',
  'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
  'vbscript:msgbox(1)',
  '//evil.example',
  // CSS-shaped strings in content fields (CSS fields are tested separately)
  'red;}</style><script>alert(1)</script>',
  'expression(alert(1))',
  'url(javascript:alert(1))',
  // Unicode
  'abc‮def',
  'a​b‌c‍d﻿',
  '＜script＞alert(1)＜/script＞',
];

/** CSS-context payloads, injected into style values with the schema bypassed (SPEC §11.3). */
export const CSS_PAYLOADS: readonly string[] = [
  'red;}</style><script>alert(1)</script>',
  'expression(alert(1))',
  'url(javascript:alert(1))',
  '#fff;background:url(x)',
  '1px;}body{display:none',
];
