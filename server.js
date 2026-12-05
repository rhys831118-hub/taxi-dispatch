const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

// 資料儲存設定
const DATA_DIR = process.env.DATA_DIR || __dirname;
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'taxi_db.json');

let db = {
  adminPwd: 'admin123',
  lineToken: '',
  lineTargetId: '',
  orderSeq: 1001,
  drivers: [
    { id: 'DRV-01', pwd: '1234', name: '王大明', plate: 'TDC-8888', type: 'TAXI', status: 'IDLE', lat: 25.0855, lng: 121.4735 },
    { id: 'DRV-02', pwd: '1234', name: '李小華', plate: 'RBE-6666', type: 'ECONOMY', status: 'IDLE', lat: 25.0820, lng: 121.4700 },
    { id: 'DRV-03', pwd: '1234', name: '陳志豪', plate: 'RCK-9999', type: 'PREMIER', status: 'IDLE', lat: 25.0880, lng: 121.4760 }
  ],
  orders: []
};

if (fs.existsSync(DB_FILE)) {
  try {
    db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
  } catch (e) {
    console.error('讀取存檔失敗，使用預設資料:', e);
  }
} else {
  saveDB();
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('存檔失敗:', e);
  }
}

async function sendLineNotify(text) {
  if (!db.lineToken || !db.lineTargetId) return;
  try {
    await fetch('https://line.me', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + db.lineToken
      },
      body: JSON.stringify({
        to: db.lineTargetId,
        messages: [{ type: 'text', text }]
      })
    });
  } catch (e) {
    console.error('LINE 推播失敗:', e.message);
  }
}

function renderHTML(mode) {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${mode === 'p' ? '線上叫車服務' : mode === 'd' ? '司機專屬工作台' : '車隊內部調度後台'}</title>
<link rel="stylesheet" href="https://unpkg.com" crossorigin=""/>
<script src="https://unpkg.com" crossorigin=""></script>
<script src="/socket.io/socket.io.js"></script>
<style>
*{box-sizing:border-box;font-family:sans-serif}
body{margin:0;background:#121417;color:#fff;display:flex;flex-direction:column;height:100vh}
.bar{background:#1e2229;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #333;gap:6px;flex-wrap:wrap}
.title{font-weight:bold;font-size:15px;color:#ff6b00}
.tab{padding:6px 12px;border:none;border-radius:6px;background:#333;color:#ccc;cursor:pointer;font-weight:bold;font-size:13px}
.tab.on{background:#ff6b00;color:#fff}
.mbtn{padding:5px 10px;border:1px solid #555;border-radius:4px;background:#121417;color:#ccc;cursor:pointer;font-size:12px}
.mbtn.on{background:#3b5bdb;color:#fff;border-color:#3b5bdb;font-weight:bold}
.main{display:grid;grid-template-columns:390px 1fr;flex:1;overflow:hidden}
@media(max-width:768px){.main{grid-template-columns:1fr;grid-template-rows:55% 45%}}
.side{background:#1e2229;padding:14px;overflow-y:auto;border-right:1px solid #333}
#map{width:100%;height:100%;min-height:300px;background:#222}
label{font-size:12px;color:#adb5bd;display:block;margin-top:6px}
input,select{width:100%;padding:8px;margin:4px 0;background:#121417;border:1px solid #444;color:#fff;border-radius:6px;font-size:13px}
.row{display:flex;gap:6px}
.btn{width:100%;padding:10px;border:none;border-radius:6px;background:#ff6b00;color:#fff;font-weight:bold;cursor:pointer;margin-top:8px;font-size:14px}
.opt{display:flex;justify-content:space-between;background:#262b34;padding:10px;border-radius:6px;margin-top:6px;cursor:pointer;border:1px solid transparent}
.opt.sel{border-color:#ff6b00;background:#2d241e}
.card{background:#262b34;padding:10px;border-radius:6px;margin-top:8px;border-left:4px solid #ff6b00;font-size:13px;line-height:1.5}
.subtab{display:flex;gap:4px;margin-bottom:10px}
</style>
</head>
<body>
<div class="bar">
  <div class="title">
    ${mode === 'p' ? '🚕 智慧線上叫車' : mode === 'd' ? '🚖 司機專屬接單系統' : '🖥️ 車隊內部調度中心'}
  </div>
  <div style="display:flex;align-items:center;gap:8px">
    <button id="m-g" class="mbtn on" onclick="switchMap('g')">標準地圖</button>
    <button id="m-a" class="mbtn" onclick="switchMap('a')">高德地圖</button>
    ${mode !== 'p' ? '<button class="mbtn" onclick="playBeep()">🔔測試響鈴</button>' : ''}
    <span id="net" style="font-size:12px;color:#51cf66">🟢 連線正常</span>
  </div>
</div>
<div class="main">
  <div class="side">
    ${mode === 'p' ? `
    <div id="v-p">
      <div class="row" style="margin-bottom:6px">
        <button id="pin-1" class="tab on" style="flex:1" onclick="changePin(1)">🟢 點地圖設上車</button>
        <button id="pin-2" class="tab" style="flex:1" onclick="changePin(2)">🔴 點地圖設下車</button>
      </div>
      <label>上車地點</label>
      <div class="row"><input id="p-up" value="新北市蘆洲區三民路100號"><button class="mbtn" onclick="geo('up')">🔍定位</button></div>
      <label>下車地點</label>
      <div class="row"><input id="p-dn" value="台北車站"><button class="mbtn" onclick="geo('dn')">🔍定位</button></div>
      <label>聯絡手機</label>
      <input id="p-ph" placeholder="請輸入手機號碼" value="0912-345-678">
      <div id="dist-txt" style="font-size:12px;color:#adb5bd;margin-top:6px">預估距離：5.0 km</div>
      <div id="cars"></div>
      <button class="btn" onclick="callCar()">立即呼叫所選車型（可複選）</button>
      <div id="p-ord"></div>
    </div>` : ''}

    ${mode === 'd' ? `
    <div id="v-d">
      <div id="d-log">
        <h3 style="margin-top:0">🚖 司機登入</h3>
        <label>司機編號</label><input id="d-id" placeholder="例如 DRV-01" value="DRV-01">
        <label>密碼</label><input id="d-pw" type="password" value="1234">
        <button class="btn" onclick="logD()">登入並開啟接單響鈴與 GPS</button>
      </div>
      <div id="d-ui" style="display:none">
        <div id="d-inf" style="font-weight:bold;margin-bottom:6px;color:#ffd43b"></div>
        <div id="d-stat" class="card" style="border-left-color:#51cf66"></div>
        <div id="d-ord"></div>
      </div>
    </div>` : ''}

    ${mode === 'a' ? `
    <div id="v-a">
      <div id="a-log">
        <h3 style="margin-top:0">🖥️ 內部員工驗證</h3>
        <label>管理員密碼</label><input id="a-pw" type="password" value="admin123">
        <button class="btn" style="background:#3b5bdb" onclick="logA()">進入調度後台</button>
      </div>
      <div id="a-ui" style="display:none">
        <div class="subtab">
          <button id="at-1" class="tab on" style="flex:1" onclick="aTab(1)">📞 電話派單</button>
          <button id="at-2" class="tab" style="flex:1" onclick="aTab(2)">🚖 司機管理</button>
          <button id="at-3" class="tab" style="flex:1" onclick="aTab(3)">⚙️ 系統設定</button>
        </div>
        <div id="ap-1">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>📞 電話建單</strong>
            <a href="/api/export.csv" target="_blank" style="background:#2b8a3e;color:#fff;padding:4px 8px;border-radius:4px;text-decoration:none;font-size:12px">📥 匯出報表</a>
          </div>
          <label>來電號碼</label><input id="a-ph" value="0988-777-666">
          <label>上車點（點地圖帶入）</label><input id="a-up" value="蘆洲長榮路200號">
          <label>派單方式</label><select id="a-as"></select>
          <button class="btn" style="background:#3b5bdb" onclick="aCall()">建單並派車</button>
          <div id="a-ord"></div>
        </div>
        <div id="ap-2" style="display:none">
          <strong>➕ 新增司機帳號</strong>
          <div class="row"><input id="nd-id" placeholder="編號(如DRV-04)"><input id="nd-pw" placeholder="密碼(如1234)"></div>
          <div class="row"><input id="nd-nm" placeholder="司機姓名"><input id="nd-pl" placeholder="車牌號碼"></div>
          <select id="nd-tp"><option value="TAXI">一般小黃</option><option value="ECONOMY">經濟快車</option><option value="PREMIER">尊榮多元</option></select>
          <button class="btn" style="background:#2b8a3e" onclick="addDrv()">新增司機</button>
          <div id="a-drvs" style="margin-top:10px"></div>
        </div>
        <div id="ap-3" style="display:none">
          <strong>🔑 修改後台管理員密碼</strong>
          <input id="np-adm" type="password" placeholder="輸入新管理員密碼">
          <hr style="border-color:#333;margin:14px 0">
          <strong>💬 LINE 官方帳號通知（選填）</strong>
          <label>Channel Access Token</label>
          <input id="cfg-lt" placeholder="貼上 LINE Token（留空則不推播）">
          <label>接收通知的群組 ID / User ID</label>
          <input id="cfg-li" placeholder="貼上 Group ID 或 User ID">
          <button class="btn" style="background:#2b8a3e" onclick="saveCfg()">更新所有設定</button>
        </div>
      </div>
    </div>` : ''}
  </div>
  <div id="map"></div>
</div>

<script>
const MODE = '${mode}';
const ioS = io();
let st = { drivers: [], orders: [] }, pin = 1, lastOrderCount = -1;
let up = { lat: 25.0845, lng: 121.4725 }, dn = { lat: 25.0478, lng: 121.5170 };
let sel = new Set(['TAXI', 'ECONOMY']), dTok = null, aTok = null, mks = {};

const map = L.map('map').setView([25.0845, 121.4725], 14);
const ly = {
  g: L.tileLayer('https://{s}about:sanitized{z}/{x}/{y}{r}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
  a: L.tileLayer('https://autonavi.com{x}&y={y}&z={z}', { maxZoom: 18 })
};
let actL = ly.g.addTo(map);
const m1 = L.marker([up.lat, up.lng]).addTo(map).bindPopup('🟢 上車點');
const m2 = L.marker([dn.lat, dn.lng]).addTo(map).bindPopup('🔴 下車點');
setTimeout(() => map.invalidateSize(), 300);

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
