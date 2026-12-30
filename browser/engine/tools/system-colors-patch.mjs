/**
 * Writes patches/native-session-system-colors.patch from system-colors.json, so the engine's table
 * can never drift from the values the tests read. The patch edits one Chromium file; pass the
 * pristine copy of it from the pinned checkout:
 *   node browser/engine/tools/system-colors-patch.mjs <src>/third_party/blink/renderer/core/layout/layout_theme.cc
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const FILE = 'third_party/blink/renderer/core/layout/layout_theme.cc';
/** The session platforms the engine accepts, with the C++ name each table carries. */
const PLATFORMS = { Win32: 'Win32', MacIntel: 'Mac', 'Linux x86_64': 'Linux' };
const SCHEMES = { light: 'Light', dark: 'Dark' };
const OPAQUE = 255;
const HEX = 16;
const BYTE_DIGITS = 2;

/** `rgb(r, g, b)` or `rgba(r, g, b, a)`, as computed style prints it, as Chromium's 0xAARRGGBB. */
export function argb(css) {
  const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number);
  const hex = (n) => Math.round(n).toString(HEX).toUpperCase().padStart(BYTE_DIGITS, '0');
  return '0x' + hex(a * OPAQUE) + hex(r) + hex(g) + hex(b);
}

/** `ThreeDFace` as Blink's keyword id, `kThreedface`. */
export const valueId = (name) => 'k' + name[0].toUpperCase() + name.slice(1).toLowerCase();

/** One constexpr table; an empty one means every colour falls through to the engine's own. */
function table(name, colors) {
  const rows = Object.entries(colors).map(([key, css]) => `    {CSSValueID::${valueId(key)}, ${argb(css)}},`);
  const head = `constexpr std::array<OyaSystemColor, ${rows.length}> kOya${name}`;
  return rows.length ? [`${head} = {{`, ...rows, '}};'] : [`${head} = {};`];
}

/** The lookup's branch for one platform. */
const branch = (platform, name) => [
  `  if (platform == "${platform}") {`,
  `    return dark ? base::span<const OyaSystemColor>(kOya${name}Dark)`,
  `                : base::span<const OyaSystemColor>(kOya${name}Light);`,
  '  }',
];

/** The block added to the file's anonymous namespace. */
export function block(colors) {
  const names = Object.entries(PLATFORMS);
  const tables = names.flatMap(([platform, name]) =>
    Object.entries(SCHEMES).flatMap(([scheme, suffix]) => table(name + suffix, colors[platform][scheme])),
  );
  return [...HEAD, ...tables, ...LOOKUP_HEAD, ...names.flatMap(([p, n]) => branch(p, n)), ...LOOKUP_TAIL, ''];
}

const HEAD = [
  "// Oya: the system colours Chrome reports on the session's platform, where this",
  "// build's host defaults differ. A Windows or Mac persona on the Linux cloud",
  '// otherwise answers ActiveText with the bare default no real Chrome there has.',
  '// Generated from browser/engine/system-colors.json by',
  '// browser/engine/tools/system-colors-patch.mjs; do not edit by hand.',
  'struct OyaSystemColor {',
  '  CSSValueID id;',
  '  unsigned argb;',
  '};',
];
const LOOKUP_HEAD = [
  'base::span<const OyaSystemColor> OyaSystemColors(const String& platform,',
  '                                              bool dark) {',
];
const LOOKUP_TAIL = [
  '  return {};',
  '}',
  "// An unconfigured session and an unlisted colour keep the engine's own answer.",
  'std::optional<Color> OyaSystemColorFor(CSSValueID id,',
  '                                       mojom::blink::ColorScheme scheme) {',
  '  const String platform = GetOyaNavigatorPlatform();',
  '  if (platform.empty()) {',
  '    return std::nullopt;',
  '  }',
  '  const bool dark = scheme == mojom::blink::ColorScheme::kDark;',
  '  for (const auto& entry : OyaSystemColors(platform, dark)) {',
  '    if (entry.id == id) {',
  '      return Color::FromRGBA32(entry.argb);',
  '    }',
  '  }',
  '  return std::nullopt;',
  '}',
];

/** Insert `lines` before the one line that equals `anchor`; a moved anchor must fail loudly. */
function before(source, anchor, lines) {
  const at = source.indexOf(anchor);
  if (at < 0 || source.indexOf(anchor, at + 1) >= 0) throw Error('Anchor not found exactly once: ' + anchor);
  return [...source.slice(0, at), ...lines, ...source.slice(at)];
}

/** The fixed edits, each as the line it goes before and the lines it adds. */
const INCLUDES = [
  [
    '#include "build/build_config.h"',
    ['#include <array>', '#include <optional>', '', '#include "base/containers/span.h"'],
  ],
  [
    '#include "third_party/blink/renderer/core/frame/local_frame.h"',
    ['#include "third_party/blink/renderer/core/frame/oya_navigator_platform.h"'],
  ],
];
/** The early return in LayoutTheme::SystemColor, above the provider split so workers take it too. */
const CALL = [
  '  if (color_provider && !WebTestSupport::IsRunningWebTest()) {',
  ['  if (const auto oya = OyaSystemColorFor(css_value_id, color_scheme)) {', '    return *oya;', '  }'],
];
/** Every edit, with the generated table placed at the top of the file's anonymous namespace. */
const edits = (colors) => [
  ...INCLUDES,
  ['// This function should match to the user-agent stylesheet.', block(colors)],
  CALL,
];

/** The pristine file with the includes, the table and the one early return. */
export const patched = (source, colors) =>
  edits(colors)
    .reduce((lines, [anchor, added]) => before(lines, anchor, added), source.split('\n'))
    .join('\n');

/** Diff the pristine file against the patched one, with the paths `git apply` expects. */
function main(pristine) {
  const colors = JSON.parse(readFileSync(resolve(here, '../system-colors.json'), 'utf8'));
  const out = join(mkdtempSync(join(tmpdir(), 'oya-colors-')), 'layout_theme.cc');
  writeFileSync(out, patched(readFileSync(pristine, 'utf8'), colors));
  const diff = spawnSync('diff', ['-u', '--label', 'a/' + FILE, '--label', 'b/' + FILE, pristine, out], {
    encoding: 'utf8',
  });
  writeFileSync(resolve(here, '../patches/native-session-system-colors.patch'), diff.stdout);
}

if (process.argv[2]) main(process.argv[2]);
