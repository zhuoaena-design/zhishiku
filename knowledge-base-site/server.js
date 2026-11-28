'use strict';
/*
 * 付费资源知识库网站 —— Node.js 零外部依赖（仅内置 http/fs/crypto/path）
 * 数据全部存放在 data.json（可用环境变量 DATA_FILE 覆盖路径）。
 * 打开次数（openCount）计数口径：每次带有效 session 成功拉取已解锁目录
 * （GET /api/catalog 且处于解锁状态）计 1 次；redeem 本身不单独计数，
 * 因为 redeem 成功后前端会立即拉一次目录，所以一次解锁通常计 1 次。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(__dirname, 'data.json');
const ADMIN_PASSWORD_ENV = process.env.ADMIN_PASSWORD || '';

/* ---------------- 种子数据 ---------------- */
const QUARK_P = 'https://pan.quark.cn/s/830da12bfde0';
const QUARK_G = 'https://pan.quark.cn/s/d69fda974a0c';
const BAIDU_IELTS = 'https://pan.baidu.com/s/1-mqblNDhTVjS8GkCkQiHLQ?pwd=0516';
const BAIDU_PINDOU = 'https://pan.baidu.com/s/1Oete8w2XrYJXjhc4TPPeIg?pwd=0516';

function seedData() {
  const pindou = (id, title, summary, featured, icon, badge, tags) => ({
    id, title, category: '拼豆图纸', summary, details: summary,
    platform: '百度网盘', resourceUrl: BAIDU_PINDOU, extractCode: '0516',
    featured: !!featured, icon, badge, tags,
  });
  return {
    version: 1,
    categories: ['学习成长', '拼豆图纸'],
    entries: [
      {
        id: 'e1',
        title: '小猪佩奇中英文版动画全集（1-11季）',
        category: '学习成长',
        summary: '国语版+英语版+音频+周边练习配套，另有特辑、动画电影、外教课视频、英语课堂精讲（1-2季）、绘本+台词剧本（英文版+中英文版）、涂色卡+拼图+练习册等（部分）；配套资源不是全季都有。',
        details: '中英文版动画1-11季（国语版+英语版+音频+周边练习配套）、特辑+动画电影、外教课视频+英语课堂+精讲（1-2季）、绘本+台词剧本（英文版+中英文版）、涂色卡+拼图+练习册等（部分）。注意：配套资源不是全季都有。',
        platform: '夸克网盘', resourceUrl: QUARK_P, extractCode: '', featured: true,
        icon: '🐷', badge: '1-11季全集', tags: ['中英文动画', '英语启蒙', '绘本剧本', '配套练习'],
      },
      {
        id: 'e2',
        title: '古诗词大全集（273份PDF）',
        category: '学习成长',
        summary: '273个PDF（共274个文件、873.3M，永久有效），覆盖小学1-6年级古诗词汇总、中考/高考必背与鉴赏、飞花令系列、看画猜诗系列（至少40个）、诗词大会题库、节气季节主题、诗人专读。文件夹名自称281份，实际273项。',
        details: '全部PDF平铺在一个文件夹里：小学分年级汇总、中考/高考必背与鉴赏、飞花令、看画猜诗、诗词大会题库、节气季节主题、诗人专读等。文件夹名自称281份高清资料，实际为273项，以页面实际数字为准。',
        platform: '夸克网盘', resourceUrl: QUARK_G, extractCode: '', featured: false,
        icon: '📖', badge: '273 份 PDF', tags: ['古诗词', '小学汇总', '中考高考', '飞花令'], isNew: true,
      },
      {
        id: 'e3',
        title: '雅思课件（全）',
        category: '学习成长',
        summary: '11个分类文件夹+1个PDF：2026年1-4月口语题库、Simon考官全套、「雅思」大文件夹117项、雅思合集46项、词以类记28个MP3、5.5/6.5/7.0分段课件讲义、剑雅4-18真题精讲、词汇语法预备课、雅思资料包。其中「好评附赠资源库」文件夹为空，不计入内容。',
        details: '2026年1-4月雅思口语题库（4个PDF）、Simon雅思考官全套、「雅思」文件夹117项、雅思合集46项、雅思词以类记28个MP3、课件讲义按5.5/6.5/7.0分段、剑雅4-18真题+精讲、词汇语法基础预备课、雅思资料包等。另有根目录PDF《100个句子记完7000个雅思单词》。「好评附赠资源库」文件夹为空，不计入内容。',
        platform: '百度网盘', resourceUrl: BAIDU_IELTS, extractCode: '0516', featured: false,
        icon: '🎓', badge: '11 个分类文件夹', tags: ['雅思', '口语题库', '剑雅真题', 'Simon', '分段课件'], isNew: true,
      },
      pindou('e4', 'Hello Kitty大全（拼豆图纸）', 'Hello Kitty拼豆图纸大全，共261项：34个子文件夹（合计833个文件）加约227张散图，款式非常全。', true, '🎀', '261 项', ['Hello Kitty', '挂件', '情侣款']),
      pindou('e5', '海绵宝宝（拼豆图纸）', '海绵宝宝拼豆图纸，共824项：约820张散图加4个文件夹，是全库数量最多的一套。', false, '🧽', '824 项', ['海绵宝宝', '散图']),
      pindou('e6', '宝可梦1-9代（拼豆图纸）', '宝可梦第1代到第9代拼豆图纸，共43项。', false, '⚡', '43 项', ['宝可梦', '皮卡丘', '伊布', '色号版']),
      pindou('e7', '海贼王（拼豆图纸）', '海贼王拼豆图纸，共30项。', false, '🏴‍☠️', '30 项', ['海贼王']),
      pindou('e8', '鬼灭之刃（拼豆图纸）', '鬼灭之刃拼豆图纸，共24项。', false, '⚔️', '24 项', ['鬼灭之刃', '九柱', '挂件']),
      pindou('e9', '星露谷（拼豆图纸）', '星露谷主题拼豆图纸，共22项。', false, '🌾', '22 项', ['星露谷']),
      pindou('e10', '蜡笔小新（拼豆图纸）', '蜡笔小新拼豆图纸：5个子文件夹加100多张散图，另含《88款蜡笔小新拼豆图纸》PDF版（82.7M）。', false, '🖍️', '100+ 张散图', ['蜡笔小新', 'PDF版']),
      pindou('e11', '心肝豆酱大合集（拼豆图纸）', '心肝豆酱拼豆图纸大合集，共7项，持续更新中。', false, '💗', '7 项', ['心肝豆酱', '持续更新']),
      pindou('e12', '三丽鸥魔法棒系列（拼豆图纸）', '三丽鸥魔法棒系列拼豆图纸，共6项。', false, '🪄', '6 项', ['三丽鸥', '魔法棒']),
      pindou('e13', '假面骑士（拼豆图纸）', '假面骑士拼豆图纸，共3个文件夹（分别含3、20、22个文件）。', false, '🦸', '3 个文件夹', ['假面骑士']),
    ],
    cards: [],
    admin: { salt: '', hash: '' },
    sessions: {},      // token -> { cardId, createdAt }
    adminSessions: {}, // token -> { createdAt }
  };
}

/* ---------------- 数据读写（原子写：临时文件 + rename） ---------------- */
let DB = null;
function saveDB() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(DB, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}
function loadDB() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      DB = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch (e) {
      console.error('data.json 解析失败，拒绝启动以免覆盖数据：', e.message);
      process.exit(1);
    }
    // 补齐可能缺失的字段（旧数据兼容）
    const s = seedData();
    if (!Array.isArray(DB.entries)) DB.entries = s.entries;
    if (!Array.isArray(DB.categories)) DB.categories = s.categories;
    if (!Array.isArray(DB.cards)) DB.cards = [];
    if (!DB.admin) DB.admin = { salt: '', hash: '' };
    if (!DB.sessions) DB.sessions = {};
    if (!DB.adminSessions) DB.adminSessions = {};
  } else {
    DB = seedData();
    saveDB();
    console.log('已生成种子数据文件：' + DATA_FILE);
  }
}

/* ---------------- 工具函数 ---------------- */
function nowISO() { return new Date().toISOString(); }
function addDaysISO(iso, days) {
  return new Date(new Date(iso).getTime() + days * 86400000).toISOString();
}
function fmtDate(iso) { return iso ? iso.slice(0, 10) : ''; }
function uid(prefix) {
  return prefix + crypto.randomBytes(6).toString('hex');
}
function randomToken() { return crypto.randomBytes(24).toString('hex'); }
function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}
function setPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  DB.admin = { salt, hash: hashPassword(password, salt) };
  saveDB();
}
function checkPassword(password) {
  if (ADMIN_PASSWORD_ENV) {
    const a = Buffer.from(String(password));
    const b = Buffer.from(ADMIN_PASSWORD_ENV);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (!DB.admin.hash) return false;
  const h = hashPassword(password, DB.admin.salt);
  const a = Buffer.from(h, 'hex');
  const b = Buffer.from(DB.admin.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function adminConfigured() {
  return !!ADMIN_PASSWORD_ENV || !!DB.admin.hash;
}
// 卡密：去掉易混字符（无 I/L/O/0/1）
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function genCode() {
  let part = () => {
    let s = '';
    for (let i = 0; i < 6; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    return s;
  };
  let code;
  do { code = 'KB-' + part() + '-' + part(); }
  while (DB.cards.some(c => c.code === code));
  return code;
}
// 卡状态推导：revoked > expired > active > unused
function cardStatus(card) {
  if (card.revoked) return 'revoked';
  if (card.activatedAt) {
    if (card.expiresAt && new Date(card.expiresAt).getTime() <= Date.now()) return 'expired';
    return 'active';
  }
  return 'unused';
}
const STATUS_LABEL = { unused: '未激活', active: '使用中', expired: '已过期', revoked: '已作废' };

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function sendJSON(res, status, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  }, extraHeaders || {}));
  res.end(body);
}
function sendHTML(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
  });
  res.end(html);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}
// 当前请求的买家 session 对应的卡（必须是使用中状态，否则视为未解锁）
function buyerCard(req) {
  const token = parseCookies(req).kb_session;
  if (!token) return null;
  const sess = DB.sessions[token];
  if (!sess) return null;
  const card = DB.cards.find(c => c.id === sess.cardId);
  if (!card) return null;
  if (cardStatus(card) !== 'active') return null;
  return card;
}
function isAdmin(req) {
  const token = parseCookies(req).kb_admin;
  return !!(token && DB.adminSessions[token]);
}
function cookieHeader(name, value, maxAgeSec) {
  return name + '=' + encodeURIComponent(value) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec;
}

/* ---------------- 买家端页面 ---------------- */
const BUYER_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>知识库 · 全库年卡</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; background: #FFF7ED; color: #1F2430; }
  .hero { background:#fff; padding: 30px 16px 10px; border-bottom:1px solid #F5E9DC; }
  .hero .in { max-width: 1080px; margin: 0 auto; }
  .badge { display:inline-flex; align-items:center; gap:7px; background:#1F2430; color:#fff; font-size:12.5px; font-weight:600; padding:7px 14px; border-radius:999px; }
  .badge .dot { width:8px; height:8px; border-radius:50%; background:#2EE6A8; display:inline-block; }
  .hero h1 { font-size:44px; line-height:1.18; font-weight:900; margin:18px 0 14px; letter-spacing:1px; }
  .hero h1 .p { color:#FF5D8F; } .hero h1 .t { color:#12B886; }
  @media(max-width:640px){ .hero h1{ font-size:31px; } }
  .hero .sub { font-size:16px; line-height:1.8; color:#4A4238; max-width:780px; }
  .pricecard { display:flex; align-items:center; gap:16px; flex-wrap:wrap; border:2px solid #FFB020; border-radius:18px; padding:18px 22px; margin:22px 0 18px; background:#FFFDF7; box-shadow:0 4px 18px rgba(255,159,28,.12); }
  .pricecard .pc-l { font-size:17px; font-weight:800; }
  .pricecard .pc-p { font-size:38px; font-weight:900; color:#F03E3E; line-height:1; }
  .pricecard .pc-r { font-size:13.5px; color:#555; line-height:1.65; }
  .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin:6px 0 18px; }
  @media(max-width:640px){ .stats{ grid-template-columns:repeat(2,1fr); } }
  .stat { border:1.5px solid #F1E4D8; border-radius:16px; padding:16px; background:#fff; }
  .stat .n { font-size:30px; font-weight:900; line-height:1.1; }
  .stat .l { font-size:13px; color:#666; margin-top:4px; }
  .n.pink{color:#FF5D8F} .n.orange{color:#FF8A3D} .n.teal{color:#12B5A5} .n.purple{color:#7B61C9}
  .feats { display:grid; grid-template-columns:repeat(3,1fr); gap:14px; margin-bottom:8px; }
  @media(max-width:800px){ .feats{ grid-template-columns:1fr; } }
  .feat { display:flex; gap:12px; border-top:1.5px solid #F1E4D8; padding:16px 2px 2px; }
  .feat .fi { flex:none; width:46px; height:46px; border-radius:14px; display:flex; align-items:center; justify-content:center; font-size:21px; }
  .fi.f1{ background:#FFE3EC; } .fi.f2{ background:#FFF3BF; } .fi.f3{ background:#D3F9D8; }
  .feat h3 { font-size:16px; margin-bottom:5px; }
  .feat p { font-size:13.5px; color:#555; line-height:1.65; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 16px; }
  .unlock { background:#fff; border:2px dashed #FF9F1C; border-radius:16px; padding:16px; margin-bottom:16px; }
  .unlock h2 { font-size:17px; margin-bottom:6px; }
  .unlock p { font-size:13px; color:#555; margin-bottom:10px; }
  .unlock .row { display:flex; gap:8px; }
  .unlock input { flex:1; padding:11px 12px; border:1.5px solid #ddd; border-radius:10px; font-size:15px; text-transform:uppercase; }
  .btn { background:#FF5D8F; color:#fff; border:none; border-radius:10px; padding:11px 18px; font-size:15px; cursor:pointer; font-weight:600; }
  .btn:active { opacity:.85; }
  .msg { margin-top:8px; font-size:13px; min-height:18px; }
  .msg.err { color:#D90429; } .msg.ok { color:#0A8754; }
  .validbar { display:none; background:#D3F9D8; border:1.5px solid #2B8A3E; color:#14532D; border-radius:12px; padding:10px 14px; margin-bottom:16px; font-size:14px; font-weight:600; }
  .tools { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; }
  .tools input[type=search] { flex:1; min-width:160px; padding:10px 12px; border:1.5px solid #ddd; border-radius:999px; font-size:14px; background:#fff; }
  .chip { border:1.5px solid #4361EE; color:#4361EE; background:#fff; border-radius:999px; padding:8px 14px; font-size:13px; cursor:pointer; }
  .chip.on { background:#4361EE; color:#fff; }
  .sec { margin: 28px 0 4px; }
  .sec-h { display:flex; align-items:center; gap:10px; margin-bottom:14px; }
  .sec-h .sq { width:14px; height:14px; border-radius:4px; background:#12B886; flex:none; }
  .sec-h.c1 .sq { background:#12B886; } .sec-h.c2 .sq { background:#E64980; } .sec-h.c3 .sq { background:#F08C00; } .sec-h.c4 .sq { background:#4361EE; }
  .sec-h h2 { font-size:25px; font-weight:900; letter-spacing:.5px; }
  .sec-h span { font-size:13px; color:#A08B76; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px; }
  .card { background:#fff; border:1.5px solid #F3E7DA; border-radius:20px; padding:18px; cursor:pointer; transition:box-shadow .15s, transform .15s; }
  .card:hover { box-shadow:0 8px 24px rgba(160,110,60,.13); transform:translateY(-2px); }
  .card .top { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; }
  .icon { width:54px; height:54px; border-radius:16px; display:flex; align-items:center; justify-content:center; font-size:26px; }
  .pill { font-size:12px; font-weight:700; padding:5px 11px; border-radius:999px; background:#E6FCF5; color:#0B8754; white-space:nowrap; }
  .card h3 { font-size:17px; line-height:1.45; margin-bottom:7px; }
  .newtag { display:inline-block; vertical-align:2px; background:#0CA678; color:#fff; font-size:11px; font-weight:700; padding:2.5px 8px; border-radius:7px; margin-left:7px; }
  .feattag { background:#E64980; }
  .card p { font-size:13.5px; color:#6B5D4F; line-height:1.6; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
  .tags { margin-top:11px; display:flex; flex-wrap:wrap; gap:6px; }
  .tags i { font-style:normal; font-size:12px; background:#FBF3E4; color:#8A6D3B; padding:4px 10px; border-radius:999px; }
  .card .foot { margin-top:14px; padding-top:13px; border-top:1.5px dashed #F0E2D0; display:flex; justify-content:space-between; align-items:center; gap:8px; }
  .card .lock { font-size:12.5px; color:#9A8B7A; }
  .card .link { font-size:12.5px; color:#0A8754; font-weight:600; }
  .card .go { font-size:13px; font-weight:700; color:#E8590C; white-space:nowrap; }
  .mchips { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0 12px; }
  .mchips i { font-style:normal; font-size:12px; padding:4px 10px; border-radius:999px; background:#FBF3E4; color:#8A6D3B; }
  .mchips i.c1 { background:#E6FCF5; color:#0B8754; font-weight:700; }
  .mchips i.c2 { background:#E7F5FF; color:#1971C2; font-weight:700; }
  .inc h4 { font-size:14px; color:#8A6D3B; margin-bottom:8px; }
  .inc ul { padding-left:18px; font-size:14px; line-height:1.85; color:#333; }
  .inc p { font-size:14px; line-height:1.75; color:#333; white-space:pre-wrap; }
  .support { background:#fff; border-radius:16px; padding:18px; margin-top:22px; }
  .support h2 { font-size:18px; margin-bottom:10px; }
  .support p, .support li { font-size:14px; line-height:1.7; color:#333; }
  .support ul { padding-left:18px; }
  .wxrow { display:flex; align-items:center; gap:10px; margin:10px 0; flex-wrap:wrap; }
  .wxnum { font-size:18px; font-weight:700; letter-spacing:1px; background:#F1F3F5; padding:8px 14px; border-radius:10px; }
  .copybtn { background:#2EC4B6; color:#fff; border:none; border-radius:10px; padding:10px 16px; font-size:14px; cursor:pointer; font-weight:600; }
  .modal { display:none; position:fixed; inset:0; background:rgba(0,0,0,.5); z-index:50; align-items:flex-end; justify-content:center; }
  .modal .box { background:#fff; width:100%; max-width:640px; max-height:86vh; overflow:auto; border-radius:20px 20px 0 0; padding:20px; }
  @media(min-width:640px){ .modal{align-items:center} .modal .box{border-radius:20px} }
  .modal h3 { font-size:19px; margin-bottom:8px; }
  .modal .meta { font-size:12px; color:#888; margin-bottom:10px; }
  .modal .body { font-size:14px; line-height:1.75; color:#333; white-space:pre-wrap; }
  .modal .res { margin-top:14px; background:#F1F8E9; border-radius:12px; padding:12px; font-size:13px; word-break:break-all; }
  .modal .res a { color:#1B6AC9; }
  .closebtn { float:right; background:#F1F3F5; border:none; width:32px; height:32px; border-radius:50%; font-size:16px; cursor:pointer; }
  footer { text-align:center; color:#999; font-size:12px; padding:24px 0 34px; }
</style>
</head>
<body>
<section class="hero">
  <div class="in">
    <span class="badge"><span class="dot"></span>资源持续上新中</span>
    <h1>一个不断长大的<br><span class="p">电子资源</span><span class="t">知识库</span></h1>
    <p class="sub">动画、绘本、拼豆图纸……所有资源按分类整理好，目录在这里全部公开。<b>全库年卡 ¥39.9，一张卡密解锁整个知识库</b>，有效期 1 年，从首次激活当天起算 365 天，有效期内上新的内容也一并包含。</p>
    <div class="pricecard">
      <span class="pc-l">全库年卡</span>
      <span class="pc-p">¥39.9</span>
      <span class="pc-r">含有效期内全部现有内容 + 上新<br>一人一卡 · 首次激活起 365 天</span>
    </div>
    <div class="stats">
      <div class="stat"><div class="n pink" id="statEntries">–</div><div class="l">条精选资源</div></div>
      <div class="stat"><div class="n orange" id="statCats">–</div><div class="l">大分类</div></div>
      <div class="stat"><div class="n teal">1221+</div><div class="l">拼豆图纸子项</div></div>
      <div class="stat"><div class="n purple">1 年</div><div class="l">首次激活起算 365 天</div></div>
    </div>
    <div class="feats">
      <div class="feat"><div class="fi f1">🔒</div><div><h3>先看目录，再决定</h3><p>全部资源的标题、分类和内容清单都在这一页，网盘链接在解锁后显示。</p></div></div>
      <div class="feat"><div class="fi f2">🔑</div><div><h3>一人一卡 · 年卡 365 天</h3><p>每位买家一张专属卡密，从首次激活当天起算 365 天；未激活不计时，卡密泄露可单独作废，不影响其他买家。</p></div></div>
      <div class="feat"><div class="fi f3">🔄</div><div><h3>有效期内上新自动包含</h3><p>知识库会持续归纳新资源，年卡有效期内上新的内容直接就能看，不需要再付一次费。</p></div></div>
    </div>
  </div>
</section>
<div class="wrap">
  <div class="validbar" id="validBar"></div>
  <section class="unlock" id="unlockBox">
    <h2>🔑 已有卡密？输入解锁全库</h2>
    <p>在卖家小红书店铺下单后会收到一张年卡卡密，在这里输入即可解锁全部网盘链接。本设备解锁后会自动记住，不用每次输入。</p>
    <div class="row">
      <input id="codeInput" placeholder="KB-XXXXXX-XXXXXX" autocomplete="off">
      <button class="btn" id="redeemBtn">解锁</button>
    </div>
    <div class="msg" id="redeemMsg"></div>
  </section>

  <div class="tools">
    <input type="search" id="searchInput" placeholder="搜索标题或内容…">
    <span id="chips"></span>
  </div>
  <div class="grid" id="grid"></div>

  <section class="support">
    <h2>💬 客服咨询</h2>
    <p>有问题加客服微信（添加时备注：知识库）：</p>
    <div class="wxrow">
      <span class="wxnum">T03****16</span>
      <button class="copybtn" id="copyWx">一键复制微信号</button>
      <span class="msg ok" id="copyMsg"></span>
    </div>
    <h2 style="margin-top:14px;">常见问题</h2>
    <ul>
      <li><b>怎么购买？</b>请到卖家的小红书店铺下单，本页只展示目录；付款后卖家会发你一张年卡卡密和本页地址。</li>
      <li><b>年卡有效期怎么算？</b>从你第一次输入卡密激活当天起算，365天有效；没激活的卡不会过期。有效期内全库内容和上新都能看。</li>
      <li><b>卡密能借给别人用吗？</b>一人一卡，卡密泄露或转卖会被作废，作废后无法解锁。</li>
      <li><b>网盘链接失效了怎么办？</b>联系客服微信，卖家核查后会更新链接。</li>
      <li><b>到期了怎么办？</b>联系客服续卡即可。</li>
    </ul>
  </section>
  <footer>知识库 · 卡密解锁后显示全部资源链接</footer>
</div>

<div class="modal" id="modal">
  <div class="box">
    <button class="closebtn" id="modalClose">✕</button>
    <h3 id="mTitle"></h3>
    <div class="meta" id="mMeta"></div>
    <div class="mchips" id="mChips"></div>
    <div class="inc" id="mInc"></div>
    <div class="res" id="mRes"></div>
  </div>
</div>

<script>
var WX_ID = 'T03270516'; // 仅供复制使用，页面可见文字只显示打码
var state = { unlocked: false, expiresAt: '', entries: [], categories: [], cat: '全部', q: '' };

function el(id){ return document.getElementById(id); }
function esc(s){ return String(s||'').replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

/* 展示字段兜底：老数据（备份导入等）没有 icon/badge/tags 时按条目 id 补齐 */
var DISPLAY = {
  e1:{icon:'🐷',badge:'1-11季全集',tags:['中英文动画','英语启蒙','绘本剧本','配套练习']},
  e2:{icon:'📖',badge:'273 份 PDF',tags:['古诗词','小学汇总','中考高考','飞花令'],isNew:true},
  e3:{icon:'🎓',badge:'11 个分类文件夹',tags:['雅思','口语题库','剑雅真题','Simon','分段课件'],isNew:true},
  e4:{icon:'🎀',badge:'261 项',tags:['Hello Kitty','挂件','情侣款']},
  e5:{icon:'🧽',badge:'824 项',tags:['海绵宝宝','散图']},
  e6:{icon:'⚡',badge:'43 项',tags:['宝可梦','皮卡丘','伊布','色号版']},
  e7:{icon:'🏴‍☠️',badge:'30 项',tags:['海贼王']},
  e8:{icon:'⚔️',badge:'24 项',tags:['鬼灭之刃','九柱','挂件']},
  e9:{icon:'🌾',badge:'22 项',tags:['星露谷']},
  e10:{icon:'🖍️',badge:'100+ 张散图',tags:['蜡笔小新','PDF版']},
  e11:{icon:'💗',badge:'7 项',tags:['心肝豆酱','持续更新']},
  e12:{icon:'🪄',badge:'6 项',tags:['三丽鸥','魔法棒']},
  e13:{icon:'🦸',badge:'3 个文件夹',tags:['假面骑士']}
};
function loadCatalog(){
  fetch('/api/catalog').then(function(r){ return r.json(); }).then(function(d){
    state.unlocked = !!d.unlocked;
    state.expiresAt = d.expiresAt || '';
    state.entries = (d.entries || []).map(function(e){
      var f = DISPLAY[e.id];
      if (f) {
        if (!e.icon) e.icon = f.icon;
        if (!e.badge) e.badge = f.badge;
        if (!e.tags || !e.tags.length) e.tags = f.tags;
        if (f.isNew) e.isNew = true;
      }
      return e;
    });
    state.categories = d.categories || [];
    render();
  }).catch(function(){});
}
var ICON_BGS = ['#E7F5FF','#FFF4E6','#F3F0FF','#E6FCF5','#FFF0F6','#FEF9E7'];
var CAT_SUBS = { '学习成长': '儿童动画 · 英语启蒙 · 古诗词 · 雅思备考', '拼豆图纸': '主题合集 · 共 1221+ 张图纸' };
function cardHtml(e, i){
  var foot = state.unlocked
    ? '<span class="link">🔓 已解锁，点开查看' + esc(e.platform || '网盘') + '链接</span>'
    : '<span class="lock">🔒 网盘链接 · 卡密解锁后可见</span>';
  return '<article class="card" data-id="' + esc(e.id) + '">' +
    '<div class="top"><span class="icon" style="background:' + ICON_BGS[i % ICON_BGS.length] + '">' + esc(e.icon || '📁') + '</span>' +
    (e.badge ? '<span class="pill">' + esc(e.badge) + '</span>' : '') + '</div>' +
    '<h3>' + esc(e.title) + (e.isNew ? '<span class="newtag">新上架</span>' : '') + (e.featured ? '<span class="newtag feattag">重点推荐</span>' : '') + '</h3>' +
    '<p>' + esc(e.summary) + '</p>' +
    (e.tags && e.tags.length ? '<div class="tags">' + e.tags.map(function(t){ return '<i>' + esc(t) + '</i>'; }).join('') + '</div>' : '') +
    '<div class="foot">' + foot + '<span class="go">看清单 →</span></div></article>';
}
function sectionHtml(cat, ci, items){
  var sub = CAT_SUBS[cat] || (items.length + ' 条资源');
  return '<div class="sec"><div class="sec-h c' + ((ci % 4) + 1) + '"><span class="sq"></span><h2>' + esc(cat) + '</h2><span>' + esc(sub) + '</span></div>' +
    '<div class="grid">' + items.map(function(e, i){ return cardHtml(e, i); }).join('') + '</div></div>';
}
function render(){
  if (el('statEntries')) el('statEntries').textContent = state.entries.length;
  if (el('statCats')) el('statCats').textContent = state.categories.length;
  if (state.unlocked) {
    el('validBar').style.display = 'block';
    el('validBar').textContent = '✅ 已解锁 · 年卡有效期至 ' + (state.expiresAt ? state.expiresAt.slice(0,10) : '');
    el('unlockBox').style.display = 'none';
  } else {
    el('validBar').style.display = 'none';
    el('unlockBox').style.display = 'block';
  }
  var cats = ['全部'].concat(state.categories);
  el('chips').innerHTML = cats.map(function(c){
    return '<button class="chip' + (state.cat===c?' on':'') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
  }).join(' ');
  var chips = el('chips').querySelectorAll('.chip');
  for (var i=0;i<chips.length;i++) chips[i].onclick = function(){ state.cat = this.getAttribute('data-cat'); render(); };

  var list = state.entries.filter(function(e){
    if (state.cat !== '全部' && e.category !== state.cat) return false;
    if (state.q) {
      var hay = (e.title + ' ' + e.summary + ' ' + (e.details||'')).toLowerCase();
      if (hay.indexOf(state.q.toLowerCase()) < 0) return false;
    }
    return true;
  });
  if (!list.length) {
    el('grid').innerHTML = '<p style="color:#888;font-size:14px;">没有找到符合的条目。</p>';
  } else if (state.cat === '全部' && !state.q) {
    var html = state.categories.map(function(c, ci){
      var items = list.filter(function(e){ return e.category === c; });
      return items.length ? sectionHtml(c, ci, items) : '';
    }).join('');
    var rest = list.filter(function(e){ return state.categories.indexOf(e.category) < 0; });
    if (rest.length) html += sectionHtml('其他资源', 2, rest);
    el('grid').innerHTML = html;
  } else {
    el('grid').innerHTML = '<div class="grid" style="margin-top:22px">' + list.map(function(e, i){ return cardHtml(e, i); }).join('') + '</div>';
  }
  var cards = el('grid').querySelectorAll('.card');
  for (var j=0;j<cards.length;j++) cards[j].onclick = function(){ openDetail(this.getAttribute('data-id')); };
}
function openDetail(id){
  var e = null;
  for (var i=0;i<state.entries.length;i++) if (state.entries[i].id === id) e = state.entries[i];
  if (!e) return;
  el('mTitle').textContent = e.title;
  el('mMeta').textContent = e.category + (e.platform ? ' · ' + e.platform : '');
  var chips = '<i class="c1">' + esc(e.category) + '</i>';
  if (e.badge) chips += '<i class="c2">' + esc(e.badge) + '</i>';
  if (e.tags && e.tags.length) chips += e.tags.map(function(t){ return '<i>' + esc(t) + '</i>'; }).join('');
  el('mChips').innerHTML = chips;
  var rawTxt = e.details || e.summary || '';
  var parts = rawTxt.split(/[、；;。]/).map(function(s){ return s.trim(); }).filter(Boolean);
  var asList = parts.length >= 3 && parts.every(function(s){ return s.length <= 42; });
  el('mInc').innerHTML = '<h4>内容包含</h4>' + (asList
    ? '<ul>' + parts.map(function(s){ return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>'
    : '<p>' + esc(rawTxt) + '</p>');
  if (state.unlocked && e.resourceUrl) {
    var html = '网盘链接：<a href="' + esc(e.resourceUrl) + '" target="_blank" rel="noopener">' + esc(e.resourceUrl) + '</a>';
    if (e.extractCode) html += '<br>提取码：<b>' + esc(e.extractCode) + '</b>';
    el('mRes').innerHTML = html;
    el('mRes').style.display = 'block';
  } else {
    el('mRes').textContent = '🔒 网盘链接是付费内容，本页不展示。用全库年卡卡密解锁后，在有效期内即可查看本条及全库所有资源的链接。';
    el('mRes').style.display = 'block';
  }
  el('modal').style.display = 'flex';
}
el('modalClose').onclick = function(){ el('modal').style.display = 'none'; };
el('modal').onclick = function(ev){ if (ev.target === this) this.style.display = 'none'; };
el('searchInput').oninput = function(){ state.q = this.value.trim(); render(); };

el('redeemBtn').onclick = function(){
  var code = el('codeInput').value.trim().toUpperCase();
  var msg = el('redeemMsg');
  if (!code) { msg.className = 'msg err'; msg.textContent = '请先输入卡密。'; return; }
  msg.className = 'msg'; msg.textContent = '验证中…';
  fetch('/api/redeem', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ code: code }) })
    .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
    .then(function(x){
      if (x.ok) {
        msg.className = 'msg ok';
        msg.textContent = '解锁成功！年卡有效期至 ' + (x.d.expiresAt || '').slice(0,10);
        loadCatalog();
      } else {
        msg.className = 'msg err';
        msg.textContent = x.d.error || '解锁失败，请检查卡密。';
      }
    }).catch(function(){ msg.className = 'msg err'; msg.textContent = '网络出错，请重试。'; });
};
el('codeInput').addEventListener('keydown', function(ev){ if (ev.key === 'Enter') el('redeemBtn').click(); });

el('copyWx').onclick = function(){
  function done(){ el('copyMsg').textContent = '微信号已复制，去微信添加时备注：知识库'; }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(WX_ID).then(done).catch(function(){ fallback(); });
  } else fallback();
  function fallback(){
    var t = document.createElement('textarea');
    t.value = WX_ID; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); done(); } catch(e){}
    document.body.removeChild(t);
  }
};
loadCatalog();
</script>
</body>
</html>`;

/* ---------------- 商家后台页面 ---------------- */
const ADMIN_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>商家后台 · 知识库</title>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif; background:#F8F9FA; color:#212529; }
  .wrap { max-width:1000px; margin:0 auto; padding:18px 14px 40px; }
  h1 { font-size:22px; margin-bottom:4px; }
  h2 { font-size:17px; margin:22px 0 10px; }
  p.tip { font-size:13px; color:#666; margin-bottom:10px; line-height:1.6; }
  .panel { background:#fff; border-radius:14px; padding:16px; box-shadow:0 1px 6px rgba(0,0,0,.05); margin-bottom:16px; }
  input, select, textarea { padding:9px 10px; border:1.5px solid #DEE2E6; border-radius:8px; font-size:14px; }
  textarea { width:100%; min-height:56px; }
  .btn { background:#4361EE; color:#fff; border:none; border-radius:8px; padding:9px 14px; font-size:14px; cursor:pointer; }
  .btn.pink { background:#FF5D8F; } .btn.gray { background:#868E96; } .btn.red { background:#E03131; } .btn.green { background:#2B8A3E; }
  .btn.sm { padding:5px 10px; font-size:12px; }
  .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .msg { font-size:13px; min-height:18px; margin-top:8px; }
  .err { color:#D90429; } .ok { color:#0A8754; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { border-bottom:1px solid #EDF0F2; padding:7px 6px; text-align:left; vertical-align:top; }
  th { color:#666; font-weight:600; white-space:nowrap; }
  td.code { font-family:monospace; font-weight:700; white-space:nowrap; }
  .st-unused{color:#888} .st-active{color:#0A8754;font-weight:700} .st-expired{color:#E67700;font-weight:700} .st-revoked{color:#D90429;font-weight:700}
  .scroll { overflow-x:auto; }
  .field { display:flex; flex-direction:column; gap:4px; font-size:12px; color:#555; flex:1; min-width:150px; }
  #loginBox { max-width:420px; margin:60px auto; }
  .genout { width:100%; min-height:70px; font-family:monospace; margin-top:8px; }
</style>
</head>
<body>
<div class="wrap">
  <div id="loginBox" class="panel" style="display:none;">
    <h1>商家后台</h1>
    <p class="tip" id="loginTip"></p>
    <div class="row">
      <input type="password" id="pwd" placeholder="管理员口令" style="flex:1;">
      <button class="btn pink" id="loginBtn"></button>
    </div>
    <div class="msg" id="loginMsg"></div>
  </div>

  <div id="mainBox" style="display:none;">
    <div class="row" style="justify-content:space-between;">
      <h1>商家后台</h1>
      <button class="btn gray sm" id="logoutBtn">退出登录</button>
    </div>
    <p class="tip">买家端在首页 <a href="/" target="_blank">/</a>。这里生成的卡密复制后发给买家即可。</p>

    <div class="panel">
      <h2 style="margin-top:0;">🎫 生成年卡卡密</h2>
      <div class="row">
        <label class="field" style="flex:0 0 110px;min-width:110px;">数量<input type="number" id="genCount" value="5" min="1" max="200"></label>
        <label class="field">买家备注（可空，如：小红书买家-小明）<input type="text" id="genNote" placeholder="备注"></label>
        <button class="btn pink" id="genBtn" style="align-self:flex-end;">批量生成</button>
      </div>
      <textarea class="genout" id="genOut" readonly placeholder="生成结果会显示在这里"></textarea>
      <div class="row"><button class="btn green sm" id="copyGenBtn">一键复制全部生成结果</button><span class="msg" id="genMsg"></span></div>
    </div>

    <div class="panel">
      <h2 style="margin-top:0;">🎫 卡密列表</h2>
      <div class="scroll"><table>
        <thead><tr><th>卡密</th><th>备注</th><th>状态</th><th>生成</th><th>激活</th><th>到期</th><th>打开次数</th><th>操作</th></tr></thead>
        <tbody id="cardRows"></tbody>
      </table></div>
    </div>

    <div class="panel">
      <h2 style="margin-top:0;">📚 内容管理</h2>
      <div class="row">
        <label class="field">标题<input type="text" id="eTitle"></label>
        <label class="field" style="flex:0 0 140px;min-width:140px;">分类<select id="eCategory"></select></label>
        <label class="field" style="flex:0 0 130px;min-width:130px;">平台<input type="text" id="ePlatform" placeholder="百度网盘/夸克网盘"></label>
      </div>
      <div class="row" style="margin-top:8px;">
        <label class="field">网盘链接<input type="text" id="eUrl"></label>
        <label class="field" style="flex:0 0 120px;min-width:120px;">提取码<input type="text" id="eCode" placeholder="无则留空"></label>
        <label class="field" style="flex:0 0 100px;min-width:100px;">重点推荐<select id="eFeatured"><option value="">否</option><option value="1">是</option></select></label>
      </div>
      <label class="field" style="margin-top:8px;">摘要<textarea id="eSummary"></textarea></label>
      <label class="field" style="margin-top:8px;">详情<textarea id="eDetails"></textarea></label>
      <div class="row" style="margin-top:10px;">
        <input type="hidden" id="eId">
        <button class="btn" id="saveEntryBtn">保存条目（新增或更新）</button>
        <button class="btn gray" id="clearEntryBtn">清空表单</button>
        <span class="msg" id="entryMsg"></span>
      </div>
      <div class="scroll" style="margin-top:12px;"><table>
        <thead><tr><th>标题</th><th>分类</th><th>平台</th><th>重点</th><th>操作</th></tr></thead>
        <tbody id="entryRows"></tbody>
      </table></div>
    </div>

    <div class="panel">
      <h2 style="margin-top:0;">🗂 分类管理</h2>
      <div class="row">
        <input type="text" id="newCat" placeholder="新分类名">
        <button class="btn sm" id="addCatBtn">新增分类</button>
        <span class="msg" id="catMsg"></span>
      </div>
      <div id="catList" style="margin-top:10px;"></div>
    </div>

    <div class="panel">
      <h2 style="margin-top:0;">💾 数据备份 / 恢复</h2>
      <p class="tip">data.json 是全部数据（条目、卡密、口令哈希）。请定期点「导出数据JSON」下载备份保存好；换平台或数据丢失时用「导入数据JSON」恢复。</p>
      <div class="row">
        <button class="btn green" id="exportBtn">导出数据JSON</button>
        <input type="file" id="importFile" accept=".json,application/json">
        <button class="btn red" id="importBtn">导入数据JSON（覆盖当前数据）</button>
        <span class="msg" id="dataMsg"></span>
      </div>
    </div>
  </div>
</div>

<script>
function el(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function api(path, opts){
  opts = opts || {};
  opts.headers = { 'Content-Type': 'application/json' };
  return fetch(path, opts).then(function(r){
    return r.json().catch(function(){ return {}; }).then(function(d){ return { status: r.status, d: d }; });
  });
}
var ENTRIES = [], CATS = [];

function checkStatus(){
  api('/api/admin/status').then(function(x){
    if (x.d.loggedIn) { el('loginBox').style.display='none'; el('mainBox').style.display='block'; loadAll(); }
    else {
      el('mainBox').style.display='none'; el('loginBox').style.display='block';
      if (x.d.setupNeeded) { el('loginTip').textContent = '首次使用：请设置一个管理员口令（务必记牢，忘了无法找回）。'; el('loginBtn').textContent = '设置口令并进入'; }
      else { el('loginTip').textContent = '请输入管理员口令登录。'; el('loginBtn').textContent = '登录'; }
      el('loginBox').dataset.setup = x.d.setupNeeded ? '1' : '';
    }
  });
}
el('loginBtn').onclick = function(){
  var pwd = el('pwd').value;
  var isSetup = el('loginBox').dataset.setup === '1';
  if (!pwd) { el('loginMsg').className='msg err'; el('loginMsg').textContent='请输入口令。'; return; }
  api(isSetup ? '/api/admin/setup' : '/api/admin/login', { method:'POST', body: JSON.stringify({ password: pwd }) }).then(function(x){
    if (x.status === 200) { el('loginMsg').textContent=''; checkStatus(); }
    else { el('loginMsg').className='msg err'; el('loginMsg').textContent = x.d.error || '登录失败。'; }
  });
};
el('pwd').addEventListener('keydown', function(ev){ if (ev.key==='Enter') el('loginBtn').click(); });
el('logoutBtn').onclick = function(){ api('/api/admin/logout', { method:'POST', body:'{}' }).then(checkStatus); };

function loadAll(){ loadCards(); loadEntries(); }
function loadCards(){
  api('/api/admin/cards').then(function(x){
    if (x.status !== 200) return;
    el('cardRows').innerHTML = x.d.cards.map(function(c){
      var ops = '';
      if (c.status !== 'revoked') ops += '<button class="btn red sm" data-act="revoke" data-id="'+c.id+'">作废</button> ';
      if (c.status === 'revoked') ops += '<button class="btn green sm" data-act="restore" data-id="'+c.id+'">恢复</button> ';
      ops += '<button class="btn gray sm" data-act="delete" data-id="'+c.id+'">删除</button>';
      return '<tr><td class="code">'+esc(c.code)+'</td><td>'+esc(c.note||'')+'</td>' +
        '<td class="st-'+c.status+'">'+esc(c.statusLabel)+'</td><td>'+esc((c.createdAt||'').slice(0,10))+'</td>' +
        '<td>'+esc((c.activatedAt||'').slice(0,10))+'</td><td>'+esc((c.expiresAt||'').slice(0,10))+'</td>' +
        '<td>'+(c.openCount||0)+'</td><td style="white-space:nowrap;">'+ops+'</td></tr>';
    }).join('') || '<tr><td colspan="8" style="color:#888;">还没有卡密，先在上面生成。</td></tr>';
    bindCardOps();
  });
}
function bindCardOps(){
  var btns = el('cardRows').querySelectorAll('button[data-act]');
  for (var i=0;i<btns.length;i++) btns[i].onclick = function(){
    var act = this.getAttribute('data-act'), id = this.getAttribute('data-id');
    if (act==='delete' && !confirm('确定删除这张卡密？删除后不可恢复。')) return;
    api('/api/admin/cards/action', { method:'POST', body: JSON.stringify({ id: id, action: act }) }).then(function(){ loadCards(); });
  };
}
el('genBtn').onclick = function(){
  var count = parseInt(el('genCount').value, 10) || 0;
  var note = el('genNote').value.trim();
  api('/api/admin/cards/generate', { method:'POST', body: JSON.stringify({ count: count, note: note }) }).then(function(x){
    if (x.status === 200) {
      el('genOut').value = x.d.codes.join('\\n');
      el('genMsg').className='msg ok'; el('genMsg').textContent = '已生成 ' + x.d.codes.length + ' 张。';
      loadCards();
    } else { el('genMsg').className='msg err'; el('genMsg').textContent = x.d.error || '生成失败。'; }
  });
};
el('copyGenBtn').onclick = function(){
  var v = el('genOut').value;
  if (!v) return;
  function done(){ el('genMsg').className='msg ok'; el('genMsg').textContent='已复制全部卡密。'; }
  if (navigator.clipboard) navigator.clipboard.writeText(v).then(done).catch(function(){ el('genOut').select(); document.execCommand('copy'); done(); });
  else { el('genOut').select(); document.execCommand('copy'); done(); }
};

function loadEntries(){
  api('/api/admin/entries').then(function(x){
    if (x.status !== 200) return;
    ENTRIES = x.d.entries; CATS = x.d.categories;
    el('eCategory').innerHTML = CATS.map(function(c){ return '<option>'+esc(c)+'</option>'; }).join('');
    el('entryRows').innerHTML = ENTRIES.map(function(e){
      return '<tr><td>'+esc(e.title)+'</td><td>'+esc(e.category)+'</td><td>'+esc(e.platform||'')+'</td><td>'+(e.featured?'⭐':'')+'</td>' +
        '<td style="white-space:nowrap;"><button class="btn sm" data-edit="'+e.id+'">编辑</button> <button class="btn red sm" data-del="'+e.id+'">删除</button></td></tr>';
    }).join('') || '<tr><td colspan="5" style="color:#888;">暂无条目。</td></tr>';
    var eb = el('entryRows').querySelectorAll('button[data-edit]');
    for (var i=0;i<eb.length;i++) eb[i].onclick = function(){ fillEntry(this.getAttribute('data-edit')); };
    var db = el('entryRows').querySelectorAll('button[data-del]');
    for (var j=0;j<db.length;j++) db[j].onclick = function(){
      var id = this.getAttribute('data-del');
      if (!confirm('确定删除这条内容？')) return;
      api('/api/admin/entries/delete', { method:'POST', body: JSON.stringify({ id: id }) }).then(loadEntries);
    };
    renderCats();
  });
}
function fillEntry(id){
  for (var i=0;i<ENTRIES.length;i++) if (ENTRIES[i].id===id) {
    var e = ENTRIES[i];
    el('eId').value = e.id; el('eTitle').value = e.title; el('eCategory').value = e.category;
    el('ePlatform').value = e.platform||''; el('eUrl').value = e.resourceUrl||'';
    el('eCode').value = e.extractCode||''; el('eFeatured').value = e.featured ? '1' : '';
    el('eSummary').value = e.summary||''; el('eDetails').value = e.details||'';
    window.scrollTo(0, document.body.scrollHeight/3);
  }
}
function clearEntry(){
  ['eId','eTitle','ePlatform','eUrl','eCode','eSummary','eDetails'].forEach(function(i){ el(i).value=''; });
  el('eFeatured').value='';
}
el('clearEntryBtn').onclick = clearEntry;
el('saveEntryBtn').onclick = function(){
  var body = { id: el('eId').value || undefined, title: el('eTitle').value.trim(), category: el('eCategory').value,
    platform: el('ePlatform').value.trim(), resourceUrl: el('eUrl').value.trim(), extractCode: el('eCode').value.trim(),
    featured: el('eFeatured').value === '1', summary: el('eSummary').value.trim(), details: el('eDetails').value.trim() };
  if (!body.title) { el('entryMsg').className='msg err'; el('entryMsg').textContent='标题不能为空。'; return; }
  api('/api/admin/entries/save', { method:'POST', body: JSON.stringify(body) }).then(function(x){
    if (x.status===200) { el('entryMsg').className='msg ok'; el('entryMsg').textContent='已保存。'; clearEntry(); loadEntries(); }
    else { el('entryMsg').className='msg err'; el('entryMsg').textContent = x.d.error || '保存失败。'; }
  });
};
function renderCats(){
  el('catList').innerHTML = CATS.map(function(c){
    return '<div class="row" style="margin-bottom:6px;"><b>'+esc(c)+'</b>' +
      '<button class="btn gray sm" data-rename="'+esc(c)+'">改名</button>' +
      '<button class="btn red sm" data-delcat="'+esc(c)+'">删除</button></div>';
  }).join('');
  var rb = el('catList').querySelectorAll('button[data-rename]');
  for (var i=0;i<rb.length;i++) rb[i].onclick = function(){
    var old = this.getAttribute('data-rename');
    var nn = prompt('把分类「'+old+'」改名为：', old);
    if (nn && nn.trim() && nn.trim()!==old) api('/api/admin/categories', { method:'POST', body: JSON.stringify({ action:'rename', name: old, newName: nn.trim() }) }).then(loadEntries);
  };
  var db = el('catList').querySelectorAll('button[data-delcat]');
  for (var j=0;j<db.length;j++) db[j].onclick = function(){
    var name = this.getAttribute('data-delcat');
    if (!confirm('删除分类「'+name+'」？该分类下的条目会保留并变为未分类。')) return;
    api('/api/admin/categories', { method:'POST', body: JSON.stringify({ action:'delete', name: name }) }).then(loadEntries);
  };
}
el('addCatBtn').onclick = function(){
  var name = el('newCat').value.trim();
  if (!name) return;
  api('/api/admin/categories', { method:'POST', body: JSON.stringify({ action:'add', name: name }) }).then(function(x){
    if (x.status===200) { el('newCat').value=''; el('catMsg').className='msg ok'; el('catMsg').textContent='已新增。'; loadEntries(); }
    else { el('catMsg').className='msg err'; el('catMsg').textContent = x.d.error || '新增失败。'; }
  });
};

el('exportBtn').onclick = function(){ window.location.href = '/api/admin/export'; };
el('importBtn').onclick = function(){
  var f = el('importFile').files[0];
  if (!f) { el('dataMsg').className='msg err'; el('dataMsg').textContent='请先选择要导入的 JSON 文件。'; return; }
  if (!confirm('导入会覆盖当前全部数据（条目、卡密、口令），确定继续？')) return;
  var reader = new FileReader();
  reader.onload = function(){
    var data;
    try { data = JSON.parse(reader.result); } catch(e) { el('dataMsg').className='msg err'; el('dataMsg').textContent='文件不是有效的 JSON。'; return; }
    api('/api/admin/import', { method:'POST', body: JSON.stringify({ data: data }) }).then(function(x){
      if (x.status===200) { el('dataMsg').className='msg ok'; el('dataMsg').textContent='导入成功，页面将刷新。'; setTimeout(function(){ location.reload(); }, 800); }
      else { el('dataMsg').className='msg err'; el('dataMsg').textContent = x.d.error || '导入失败。'; }
    });
  };
  reader.readAsText(f);
};

checkStatus();
</script>
</body>
</html>`;

/* ---------------- 路由 ---------------- */
function publicEntry(e) {
  // 未解锁时在服务端剥离链接字段，绝不下发
  return {
    id: e.id, title: e.title, category: e.category, summary: e.summary,
    details: e.details, platform: e.platform, featured: !!e.featured,
    icon: e.icon || '', badge: e.badge || '', tags: Array.isArray(e.tags) ? e.tags : [], isNew: !!e.isNew,
  };
}
function fullEntry(e) {
  return Object.assign(publicEntry(e), {
    resourceUrl: e.resourceUrl || '', extractCode: e.extractCode || '',
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const method = req.method;

    /* 页面 */
    if (method === 'GET' && p === '/') return sendHTML(res, 200, BUYER_HTML);
    if (method === 'GET' && p === '/admin') return sendHTML(res, 200, ADMIN_HTML);
    if (method === 'GET' && p === '/healthz') return sendJSON(res, 200, { ok: true });

    /* 买家：目录（未解锁剥离链接） */
    if (method === 'GET' && p === '/api/catalog') {
      const card = buyerCard(req);
      if (card) {
        // 打开次数计数口径：每次带有效 session 拉取已解锁目录计 1 次
        card.openCount = (card.openCount || 0) + 1;
        saveDB();
        return sendJSON(res, 200, {
          unlocked: true,
          expiresAt: card.expiresAt,
          categories: DB.categories,
          entries: DB.entries.map(fullEntry),
        });
      }
      return sendJSON(res, 200, {
        unlocked: false,
        expiresAt: '',
        categories: DB.categories,
        entries: DB.entries.map(publicEntry),
      });
    }

    /* 买家：卡密兑换 */
    if (method === 'POST' && p === '/api/redeem') {
      const body = await readBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      if (!code) return sendJSON(res, 400, { error: '请输入卡密。' });
      const card = DB.cards.find(c => c.code === code);
      if (!card) return sendJSON(res, 404, { error: '卡密不存在，请检查是否输错。' });
      if (card.revoked) return sendJSON(res, 403, { error: '这张卡密已作废，请联系客服。' });
      const st = cardStatus(card);
      if (st === 'expired') {
        return sendJSON(res, 403, {
          error: '这张年卡已于 ' + fmtDate(card.expiresAt) + ' 到期，请联系卖家续费。',
          expiresAt: card.expiresAt,
        });
      }
      if (!card.activatedAt) {
        card.activatedAt = nowISO();
        card.expiresAt = addDaysISO(card.activatedAt, 365);
      }
      const token = randomToken();
      DB.sessions[token] = { cardId: card.id, createdAt: nowISO() };
      saveDB();
      return sendJSON(res, 200,
        { ok: true, expiresAt: card.expiresAt },
        { 'Set-Cookie': cookieHeader('kb_session', token, 400 * 86400) });
    }

    /* 买家：退出解锁 */
    if (method === 'POST' && p === '/api/logout') {
      const token = parseCookies(req).kb_session;
      if (token) { delete DB.sessions[token]; saveDB(); }
      return sendJSON(res, 200, { ok: true },
        { 'Set-Cookie': cookieHeader('kb_session', '', 0) });
    }

    /* 后台：状态 */
    if (method === 'GET' && p === '/api/admin/status') {
      return sendJSON(res, 200, {
        setupNeeded: !adminConfigured(),
        loggedIn: isAdmin(req),
      });
    }
    /* 后台：首次设置口令 */
    if (method === 'POST' && p === '/api/admin/setup') {
      if (adminConfigured()) return sendJSON(res, 400, { error: '管理员口令已经设置过了。' });
      const body = await readBody(req);
      const pwd = String(body.password || '');
      if (pwd.length < 4) return sendJSON(res, 400, { error: '口令至少 4 位。' });
      setPassword(pwd);
      const token = randomToken();
      DB.adminSessions[token] = { createdAt: nowISO() };
      saveDB();
      return sendJSON(res, 200, { ok: true },
        { 'Set-Cookie': cookieHeader('kb_admin', token, 7 * 86400) });
    }
    /* 后台：登录 / 退出 */
    if (method === 'POST' && p === '/api/admin/login') {
      const body = await readBody(req);
      if (!adminConfigured()) return sendJSON(res, 400, { error: '尚未设置管理员口令。' });
      if (!checkPassword(String(body.password || ''))) {
        return sendJSON(res, 401, { error: '口令不正确。' });
      }
      const token = randomToken();
      DB.adminSessions[token] = { createdAt: nowISO() };
      saveDB();
      return sendJSON(res, 200, { ok: true },
        { 'Set-Cookie': cookieHeader('kb_admin', token, 7 * 86400) });
    }
    if (method === 'POST' && p === '/api/admin/logout') {
      const token = parseCookies(req).kb_admin;
      if (token) { delete DB.adminSessions[token]; saveDB(); }
      return sendJSON(res, 200, { ok: true },
        { 'Set-Cookie': cookieHeader('kb_admin', '', 0) });
    }

    /* 以下后台接口一律要求登录 */
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return sendJSON(res, 401, { error: '未登录。' });

      if (method === 'GET' && p === '/api/admin/cards') {
        const cards = DB.cards.slice().reverse().map(c => ({
          id: c.id, code: c.code, note: c.note || '',
          status: cardStatus(c), statusLabel: STATUS_LABEL[cardStatus(c)],
          createdAt: c.createdAt, activatedAt: c.activatedAt || '',
          expiresAt: c.expiresAt || '', openCount: c.openCount || 0,
        }));
        return sendJSON(res, 200, { cards });
      }
      if (method === 'POST' && p === '/api/admin/cards/generate') {
        const body = await readBody(req);
        const count = Math.max(1, Math.min(200, parseInt(body.count, 10) || 0));
        if (!count) return sendJSON(res, 400, { error: '数量不合法。' });
        const note = String(body.note || '').slice(0, 100);
        const codes = [];
        for (let i = 0; i < count; i++) {
          const code = genCode();
          DB.cards.push({
            id: uid('c'), code, note, createdAt: nowISO(),
            activatedAt: '', expiresAt: '', revoked: false, openCount: 0,
          });
          codes.push(code);
        }
        saveDB();
        return sendJSON(res, 200, { ok: true, codes });
      }
      if (method === 'POST' && p === '/api/admin/cards/action') {
        const body = await readBody(req);
        const idx = DB.cards.findIndex(c => c.id === body.id);
        if (idx < 0) return sendJSON(res, 404, { error: '卡密不存在。' });
        if (body.action === 'revoke') DB.cards[idx].revoked = true;
        else if (body.action === 'restore') DB.cards[idx].revoked = false;
        else if (body.action === 'delete') DB.cards.splice(idx, 1);
        else return sendJSON(res, 400, { error: '未知操作。' });
        saveDB();
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'GET' && p === '/api/admin/entries') {
        return sendJSON(res, 200, { entries: DB.entries.map(fullEntry), categories: DB.categories });
      }
      if (method === 'POST' && p === '/api/admin/entries/save') {
        const body = await readBody(req);
        const entry = {
          id: body.id || uid('e'),
          title: String(body.title || '').slice(0, 200),
          category: String(body.category || '未分类').slice(0, 50),
          summary: String(body.summary || '').slice(0, 2000),
          details: String(body.details || '').slice(0, 5000),
          platform: String(body.platform || '').slice(0, 50),
          resourceUrl: String(body.resourceUrl || '').slice(0, 2000),
          extractCode: String(body.extractCode || '').slice(0, 50),
          featured: !!body.featured,
        };
        if (!entry.title) return sendJSON(res, 400, { error: '标题不能为空。' });
        const prevEntry = DB.entries.find(e => e.id === entry.id);
        if (prevEntry) { // 后台表单没有的展示字段（图标/数量徽标/标签/新上架）保留原值，避免编辑时被清掉
          entry.icon = prevEntry.icon || ''; entry.badge = prevEntry.badge || '';
          entry.tags = Array.isArray(prevEntry.tags) ? prevEntry.tags : []; entry.isNew = !!prevEntry.isNew;
        }
        if (!DB.categories.includes(entry.category)) DB.categories.push(entry.category);
        const idx = DB.entries.findIndex(e => e.id === entry.id);
        if (idx >= 0) DB.entries[idx] = entry; else DB.entries.push(entry);
        saveDB();
        return sendJSON(res, 200, { ok: true, id: entry.id });
      }
      if (method === 'POST' && p === '/api/admin/entries/delete') {
        const body = await readBody(req);
        DB.entries = DB.entries.filter(e => e.id !== body.id);
        saveDB();
        return sendJSON(res, 200, { ok: true });
      }
      if (method === 'POST' && p === '/api/admin/categories') {
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        if (body.action === 'add') {
          if (!name) return sendJSON(res, 400, { error: '分类名不能为空。' });
          if (DB.categories.includes(name)) return sendJSON(res, 400, { error: '分类已存在。' });
          DB.categories.push(name);
        } else if (body.action === 'rename') {
          const newName = String(body.newName || '').trim();
          if (!newName) return sendJSON(res, 400, { error: '新分类名不能为空。' });
          const idx = DB.categories.indexOf(name);
          if (idx < 0) return sendJSON(res, 404, { error: '分类不存在。' });
          DB.categories[idx] = newName;
          DB.entries.forEach(e => { if (e.category === name) e.category = newName; });
        } else if (body.action === 'delete') {
          DB.categories = DB.categories.filter(c => c !== name);
          DB.entries.forEach(e => { if (e.category === name) e.category = '未分类'; });
        } else {
          return sendJSON(res, 400, { error: '未知操作。' });
        }
        saveDB();
        return sendJSON(res, 200, { ok: true, categories: DB.categories });
      }
      if (method === 'GET' && p === '/api/admin/export') {
        const body = JSON.stringify(DB, null, 2);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="knowledge-base-data.json"',
          'Content-Length': Buffer.byteLength(body),
        });
        return res.end(body);
      }
      if (method === 'POST' && p === '/api/admin/import') {
        const body = await readBody(req);
        const data = body.data;
        if (!data || !Array.isArray(data.entries) || !Array.isArray(data.cards)) {
          return sendJSON(res, 400, { error: '导入文件格式不对：缺少 entries/cards。' });
        }
        const s = seedData();
        DB = {
          version: data.version || 1,
          categories: Array.isArray(data.categories) ? data.categories : s.categories,
          entries: data.entries,
          cards: data.cards,
          admin: data.admin || { salt: '', hash: '' },
          sessions: data.sessions || {},
          adminSessions: DB.adminSessions, // 保留当前登录态，避免导入后把自己踢下线
        };
        saveDB();
        return sendJSON(res, 200, { ok: true });
      }
      return sendJSON(res, 404, { error: '接口不存在。' });
    }

    return sendJSON(res, 404, { error: 'Not Found' });
  } catch (e) {
    console.error(e);
    return sendJSON(res, 500, { error: '服务器出错：' + e.message });
  }
});

loadDB();
server.listen(PORT, () => {
  console.log('知识库网站已启动：http://localhost:' + PORT);
  console.log('买家端 /  商家后台 /admin  数据文件 ' + DATA_FILE);
});
