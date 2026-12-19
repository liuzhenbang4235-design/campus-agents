'use strict';
// UI 令牌测试：校验 dist/styles.css 已切换到 ui-kit-2 设计系统。
// 依据《项目修改计划25：平台 UI 适配「金融仪表盘」设计规范》第五节。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../dist/styles.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');

// 开场照片页保留深色，这些选择器里的色值不参与令牌化。
// 深蓝主题块与主题预览色块本身就是色值表，同样不参与「硬编码残留」检查。
const DARK_SECTIONS = [
  '.shell-home', 'body:has(.shell-home)', '.poster-stage', '.poster-frame',
  '.poster-copy', '.poster-arrow', '.entry-prompt', '.poster-dot', '.menu-square',
  ':root[data-theme=', '.theme-swatch'
];
// 规则里出现这些关键字的段落视为深色区，跳过残留检查。
function withoutDarkSections(source) {
  return source.split('}').filter(part => {
    const sel = part.split('{')[0];
    return !DARK_SECTIONS.some(dark => sel.includes(dark));
  }).join('}');
}
// :root 里是令牌定义表本身（值就是色值），不参与「硬编码残留」检查。
const afterRoot = css.slice(css.indexOf('}', css.indexOf(':root{')) + 1);
const body = withoutDarkSections(afterRoot);

test('T1 :root 含全部 ui-kit-2 令牌', () => {
  const tokens = [
    '--fin-brand-50', '--fin-brand-100', '--fin-brand-500', '--fin-brand-600', '--fin-brand-700',
    '--fin-ok-100', '--fin-ok-500', '--fin-danger-100', '--fin-danger-500', '--fin-warn-100', '--fin-warn-500',
    '--fin-ink-900', '--fin-ink-800', '--fin-ink-700', '--fin-ink-600', '--fin-ink-500',
    '--fin-ink-400', '--fin-ink-300', '--fin-ink-200',
    '--fin-bg', '--fin-nav-bg', '--fin-nav-hover', '--fin-nav-divider', '--fin-frame', '--fin-card', '--fin-track', '--fin-soft', '--fin-chart-bar', '--fin-tooltip',
    '--fin-nav-board', '--fin-nav-board-tint', '--fin-nav-help', '--fin-nav-help-tint',
    '--fin-nav-mine', '--fin-nav-mine-tint', '--fin-nav-chat', '--fin-nav-chat-tint',
    '--fin-nav-gallery', '--fin-nav-gallery-tint', '--fin-nav-upload', '--fin-nav-upload-tint',
    '--fin-nav-team', '--fin-nav-team-tint', '--fin-nav-admin', '--fin-nav-admin-tint',
    '--fin-border', '--fin-divider', '--fin-divider-2', '--fin-card-border',
    '--fin-radius-window', '--fin-radius-card', '--fin-radius-ctl', '--fin-radius-badge', '--fin-radius-pill',
    '--fin-space-1', '--fin-space-2', '--fin-space-3', '--fin-space-4', '--fin-space-5', '--fin-space-6', '--fin-space-7', '--fin-space-8',
    '--fin-shadow-card', '--fin-shadow-pop', '--fin-shadow-seg',
    '--fin-text-xl', '--fin-text-lg', '--fin-text-md', '--fin-text-sm', '--fin-text-xs', '--fin-text-num',
    '--fin-control-h', '--fin-input-h', '--fin-seg-h', '--fin-nav-h', '--fin-row-h', '--fin-avatar', '--fin-tile',
    '--fin-icon', '--fin-icon-sm', '--fin-ease', '--fin-dur'
  ];
  for (const token of tokens) {
    assert.match(css, new RegExp(token.replace(/[-]/g, '\\-') + ':'), '缺少令牌 ' + token);
  }
  // 旧变量桥接到新令牌，var(--blue) 等引用自动跟随。
  assert.match(css, /--blue:var\(--fin-brand-500\)/);
  assert.match(css, /--ink:var\(--fin-ink-800\)/);
  assert.match(css, /--muted:var\(--fin-ink-500\)/);
  assert.match(css, /--line:var\(--fin-border\)/);
  assert.match(css, /--white:var\(--fin-card\)/);
});

test('T2 除开场照片页外没有硬编码色值', () => {
  const leftover = body.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  assert.deepEqual(leftover, [], '仍有硬编码色值：' + leftover.join(' '));
});

test('T3 主色唯一：旧主色与旧强调色已清除', () => {
  for (const gone of ['#2844db', '#2038bd', '#e9edff', '#edf0ff', '#f4f6fb', '#f3f3f5']) {
    assert.doesNotMatch(body, new RegExp(gone, 'i'), '仍存在旧色值 ' + gone);
  }
  // 青柠绿只作为品牌识别色保留在 :root 与品牌位。
  const limeUses = (css.match(/#d9f887/gi) || []).length;
  assert.ok(limeUses <= 4, '青柠绿使用过多：' + limeUses);
});

test('T4 卡片白底、细边界、带极淡投影', () => {
  for (const sel of ['.agent-card', '.panel', '.stat', '.review-card', '.auth-card']) {
    const rule = css.match(new RegExp('(?:^|[};\\s])' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{[^}]*\\}'));
    assert.ok(rule, '找不到规则 ' + sel);
    assert.match(rule[0], /background:var\(--fin-card\)/, sel + ' 底色应为白色卡片');
    assert.match(rule[0], /border:1px solid var\(--fin-card-border\)/, sel + ' 应有 1px 深色细边界');
    assert.match(rule[0], /box-shadow:var\(--fin-shadow-card\)/, sel + ' 应有极淡投影');
  }
});

test('T5 圆角收敛到三档加胶囊特例', () => {
  const radii = [...body.matchAll(/border-radius:([^;}]+)/g)].map(m => m[1].trim());
  const allowed = new Set([
    'var(--fin-radius-card)', 'var(--fin-radius-ctl)', 'var(--fin-radius-badge)', 'var(--fin-radius-pill)',
    '50%', '0', '2px', '99px', '24px', '20px', '14px'
  ]);
  for (const r of radii) {
    // 允许气泡的复合圆角写法：全部由三档令牌拼成。
    if (/^(var\(--fin-radius-[a-z]+\)|0|4px)( (var\(--fin-radius-[a-z]+\)|0|4px))*$/.test(r)) continue;
    assert.ok(allowed.has(r), '未收口的圆角：' + r);
  }
});

test('T6 侧栏为独立灰色面板，不再是深藏青', () => {
  const sidebar = css.match(/\.sidebar\{[^}]*\}/);
  assert.ok(sidebar);
  assert.match(sidebar[0], /background:var\(--fin-nav-bg\)/);
  assert.match(css, /--fin-nav-bg:#ECEEF5/);
  assert.doesNotMatch(css, /linear-gradient\(180deg,#1c2946/);
  assert.doesNotMatch(css, /background:#14203b/);
});

test('T7 侧栏选中态为同色浅底 + 该项强调色图标', () => {
  const active = css.match(/\.sidebar \.nav-link\.active\{[^}]*\}/);
  assert.ok(active);
  assert.match(active[0], /background:var\(--nav-tint,var\(--fin-brand-50\)\)/);
  assert.doesNotMatch(active[0], /#d9f887/);
  assert.match(css, /\.sidebar \.nav-link\.active \.icon\{[^}]*color:var\(--nav-accent,var\(--fin-brand-500\)\)/);
});

test('T8 聊天页已对齐令牌，不再使用独立灰阶', () => {
  for (const gone of ['#1b1b1f', '#8b8f98', '#9a9ca3', '#3a3d45', '#4b4f58', '#e8e8ec', '#ececf0']) {
    assert.doesNotMatch(body, new RegExp(gone, 'i'), '聊天页仍存在旧色阶 ' + gone);
  }
  assert.match(css, /\.chat-v2\{[^}]*color:var\(--fin-ink-800\)/);
});

test('T9 字阶对齐设计规范', () => {
  assert.match(css, /h1\{font-size:var\(--fin-text-xl\)/);
  assert.match(css, /h2\{font-size:var\(--fin-text-lg\)/);
  assert.match(css, /h3\{font-size:var\(--fin-text-md\)/);
  assert.match(css, /small,\.small\{font-size:var\(--fin-text-sm\)/);
  assert.match(css, /\.eyebrow\{font-size:var\(--fin-text-xs\)/);
  assert.match(css, /\.stat strong\{[^}]*font-size:var\(--fin-text-num\)/);
});

test('T10 favicon 使用新主色', () => {
  assert.match(html, /%233265F0/);
  assert.doesNotMatch(html, /%232844db/);
});

test('T11 开场照片页未被误伤', () => {
  assert.match(css, /\.poster-stage\{[^}]*touch-action:pan-x pan-y/);
  assert.match(css, /\.poster-photo\{[^}]*object-fit:cover/);
  assert.match(css, /\.entry-prompt\{[^}]*position:absolute/);
  assert.match(css, /\.shell-home\{[^}]*background:#07090f/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{[\s\S]*?\.entry-prompt\{animation:none\}/);
});

test('T12 侧栏底色与主功能页面底色不同', () => {
  const navBg = css.match(/--fin-nav-bg:(#[0-9A-Fa-f]{6})/);
  const pageBg = css.match(/--fin-bg:(#[0-9A-Fa-f]{6})/);
  assert.ok(navBg && pageBg);
  assert.notEqual(navBg[1].toUpperCase(), pageBg[1].toUpperCase());
});

test('T13 每个导航项有独立强调色与同色浅底', () => {
  const routes = ['board', 'help', 'mine', 'chat/affairs', 'gallery', 'upload', 'team', 'kb', 'admin'];
  const accents = [];
  for (const route of routes) {
    const rule = css.match(new RegExp('\\.sidebar \\.nav-link\\[href="#' + route + '"\\]\\{[^}]*\\}'));
    assert.ok(rule, '缺少导航项配色 ' + route);
    const accent = rule[0].match(/--nav-accent:var\((--fin-nav-[a-z]+)\)/);
    const tint = rule[0].match(/--nav-tint:var\((--fin-nav-[a-z]+-tint)\)/);
    assert.ok(accent && tint, route + ' 的强调色或浅底缺失');
    assert.match(css, new RegExp(accent[1] + ':#[0-9A-Fa-f]{6}'));
    assert.match(css, new RegExp(tint[1] + ':#[0-9A-Fa-f]{6}'));
    accents.push(accent[1]);
  }
  assert.equal(new Set(accents).size, routes.length, '导航项强调色应两两不同');
});

test('T14 侧栏相邻导航项之间有可见分隔线', () => {
  assert.match(css, /\.sidebar \.nav-link\{[^}]*position:relative/);
  const rule = css.match(/\.sidebar \.nav-link \+ \.nav-link:before\{[^}]*\}/);
  assert.ok(rule);
  assert.match(rule[0], /height:1px/);
  assert.match(rule[0], /background:var\(--fin-nav-divider\)/);
  assert.match(rule[0], /left:12px/);
  assert.match(rule[0], /right:12px/);
  assert.match(rule[0], /pointer-events:none/);
});

test('T15 互助通达列表的页面级覆盖保留细边界', () => {
  const rule = css.match(/\.board-page \.board-list\.panel,\.board-page \.board-inbox\.panel\{[^}]*\}/);
  assert.ok(rule, '找不到互助通达列表的页面级覆盖规则');
  assert.match(rule[0], /border:1px solid var\(--fin-card-border\)/);
  assert.match(rule[0], /box-shadow:var\(--fin-shadow-card\)/);
});

test('T16 卡片边界令牌比通用分隔线更深', () => {
  const card = css.match(/--fin-card-border:(#[0-9A-Fa-f]{6})/);
  const divider = css.match(/--fin-divider-2:(#[0-9A-Fa-f]{6})/);
  assert.ok(card && divider, '缺少卡片边界或分隔线令牌');
  const sum = hex => [1, 3, 5].reduce((total, i) => total + parseInt(hex.slice(i, i + 2), 16), 0);
  assert.ok(sum(card[1]) < sum(divider[1]), '卡片边界应比分隔线更深：' + card[1] + ' vs ' + divider[1]);
});

test('T17 日期选择输入框有清晰细边框', () => {
  const filter = css.match(/\.board-date-pick input\{[^}]*\}/);
  assert.ok(filter, '找不到筛选栏日期输入框规则');
  assert.match(filter[0], /border:1px solid var\(--fin-card-border\)/);
  const picker = css.match(/#board-date\{[^}]*\}/);
  assert.ok(picker, '找不到求助表单日期输入框规则');
  assert.match(picker[0], /border:1px solid var\(--fin-card-border\)/);
  assert.match(picker[0], /border-radius:var\(--fin-radius-ctl\)/);
});

test('T18 侧栏加深后悬停与分隔线仍可见', () => {
  const token = name => {
    const found = css.match(new RegExp(name + ':(#[0-9A-Fa-f]{6})'));
    assert.ok(found, '缺少令牌 ' + name);
    return found[1];
  };
  const sum = hex => [1, 3, 5].reduce((total, i) => total + parseInt(hex.slice(i, i + 2), 16), 0);
  const bg = token('--fin-nav-bg');
  assert.ok(sum(token('--fin-nav-hover')) < sum(bg), '悬停色应比侧栏底色更深');
  assert.ok(sum(token('--fin-nav-divider')) < sum(bg), '分隔线应比侧栏底色更深');
});

test('T19 右侧界面形成侧栏、凹槽面、画布、卡片四层明度阶梯', () => {
  const token = name => {
    const found = css.match(new RegExp(name + ':(#[0-9A-Fa-f]{6})'));
    assert.ok(found, '缺少令牌 ' + name);
    return found[1];
  };
  const sum = hex => [1, 3, 5].reduce((total, i) => total + parseInt(hex.slice(i, i + 2), 16), 0);
  assert.match(css, /--fin-bg:#F6F7FB/);
  assert.match(css, /--fin-soft:#EFF1F7/);
  const nav = sum(token('--fin-nav-bg'));
  const soft = sum(token('--fin-soft'));
  const bg = sum(token('--fin-bg'));
  const card = sum(token('--fin-card'));
  assert.ok(nav < soft, '凹槽层应比侧栏浅');
  assert.ok(soft < bg, '画布应比凹槽层浅');
  assert.ok(bg < card, '卡片应比画布浅');
  assert.match(css, /\.shell-plain\{background:var\(--fin-bg\)\}/);
});
