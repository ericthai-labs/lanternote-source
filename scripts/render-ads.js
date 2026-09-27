// Copyright © 2026 Eric Thai - Thai Ba Hoa. All rights reserved. See LICENSE.txt.
// Advert pictures and the illustrated guide PDF, from the screenshots of scripts/shots.js:
//   LUMEN_SRC=. npx electron scripts/render-ads.js <shots dir> <ads out dir> [guide.md guide.pdf]
// Render to a local drive, then copy into OneDrive (OneDrive may lock files being overwritten).
// Electron script: builds the advert pages from the raw screenshots and
// captures them as PNG; renders the guide HTML to PDF.
//   electron render.js <shots dir> <ads out dir> <guide md> <guide pdf>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const [shots, outAds, guideMd, guidePdf] = process.argv.slice(2).filter((a) => !a.startsWith('--') && !a.endsWith('render.js') && a !== '.');
const url = (f) => 'file:///' + path.join(shots, f).replace(/\\/g, '/');

const BASE = `*{box-sizing:border-box;margin:0}body{font-family:"Segoe UI",system-ui,sans-serif;color:#e8ecf7;background:#05070f;overflow:hidden}
.brand{font-weight:800;letter-spacing:.32em;font-size:22px;color:#b9c7ff;text-shadow:0 0 14px rgba(140,170,255,.5)}
.brand b{display:inline-block;width:12px;height:12px;border-radius:50%;background:#fff8e6;box-shadow:0 0 12px #fff;margin-right:12px;vertical-align:2px}
h1{font-weight:800;line-height:1.08;letter-spacing:-.01em}
.sub{color:#b3bdd8;line-height:1.45}
.foot{color:#8591b3;font-size:18px;letter-spacing:.04em}
.chip{display:inline-block;padding:6px 14px;border-radius:20px;border:1px solid rgba(150,175,255,.3);background:rgba(20,28,56,.7);margin:0 8px 8px 0;font-size:18px;color:#cfd8f2}
.shot{border-radius:14px;overflow:hidden;box-shadow:0 30px 90px rgba(0,0,0,.65),0 0 0 1px rgba(150,175,255,.18)}
.shot img{display:block;width:100%}
.bg{position:absolute;inset:0;background:radial-gradient(ellipse at 20% 10%,rgba(123,91,214,.28),transparent 55%),radial-gradient(ellipse at 90% 90%,rgba(47,111,219,.25),transparent 55%),#060913}`;
// raw app screenshots have the 40 px toolbar on top: crop it with a negative margin
const crop = (f, top = 40) => `<div class="shot"><img src="${url(f)}" style="margin-top:-${top}px"></div>`;

const ADS = [
  ['ad-01-thien-ha-1920x1080', 1920, 1080, `
    <div style="position:absolute;inset:0;background:url('${url('ad-raw-galaxy-wide.png')}') no-repeat;background-position:380px -40px;background-size:1920px 1080px"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(5,7,15,.96) 0%,rgba(5,7,15,.85) 30%,rgba(5,7,15,0) 55%)"></div>
    <div style="position:absolute;left:110px;top:170px;width:760px">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:78px;margin:44px 0 30px">Kho ghi chú của bạn<br>là một thiên hà.</h1>
      <p class="sub" style="font-size:28px">Mỗi ngôi sao là một ghi chú. Mỗi nhánh là một thư mục. Ghi chú vừa sửa sáng lên. Phóng to, rê chuột, bấm để mở.</p>
      <div style="margin-top:40px"><span class="chip">200.000 ghi chú vẫn mượt</span><span class="chip">Không cần card đồ hoạ</span><span class="chip">Mở thẳng thư mục Markdown sẵn có</span></div>
    </div>
    <div class="foot" style="position:absolute;left:110px;bottom:70px">Ứng dụng Windows · Mọi dữ liệu ở lại trên máy bạn</div>`],
  ['ad-02-command-center-1920x1080', 1920, 1080, `<div class="bg"></div>
    <div style="position:absolute;left:0;right:0;top:70px;text-align:center">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:64px;margin:26px 0 14px">Một trang. Thấy hết mọi việc.</h1>
      <p class="sub" style="font-size:26px">Command Center dựng từ một ghi chú: dự án, hạn chót, việc mới sửa — tự cập nhật.</p>
    </div>
    <div style="position:absolute;left:250px;right:250px;top:330px">${crop('ad-raw-cc-wide.png')}</div>`],
  ['ad-03-dataview-1920x1080', 1920, 1080, `<div class="bg"></div>
    <div style="position:absolute;left:100px;top:230px;width:600px">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:52px;margin:40px 0 28px">Viết bằng Markdown.<br>Hỏi như một<br>cơ sở dữ liệu.</h1>
      <p class="sub" style="font-size:26px">Liên kết [[…]], tag, callout, canvas, mẫu ghi chú và bảng truy vấn tự cập nhật. Ghi chú vẫn là file .md thường, không bị khoá vào ứng dụng nào.</p>
    </div>
    <div style="position:absolute;left:720px;top:190px;width:1090px">${crop('ad-raw-dataview-wide.png')}</div>`],
  ['ad-04-do-thi-1920x1080', 1920, 1080, `
    <div style="position:absolute;inset:0;background:url('${url('ad-raw-graph-wide.png')}') no-repeat;background-position:0 -40px;background-size:1920px 1080px"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,rgba(5,7,15,.97) 0%,rgba(5,7,15,.8) 34%,rgba(5,7,15,0) 60%)"></div>
    <div style="position:absolute;left:110px;bottom:90px;width:1300px">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:66px;margin:30px 0 20px">Đồ thị liên kết cho kho rất lớn.</h1>
      <p class="sub" style="font-size:27px">Hàng trăm nghìn ghi chú và liên kết, sắp xếp một lần rồi mở ngay — chạy cả trên máy không có card đồ hoạ.</p>
    </div>`],
  ['ad-05-bam-mot-ngoi-sao-1920x1080', 1920, 1080, `
    <div style="position:absolute;inset:0;background:url('${url('ad-raw-galaxy-zoom-wide.png')}') no-repeat;background-position:0 -40px;background-size:1920px 1080px"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(5,7,15,0) 45%,rgba(5,7,15,.9) 72%,rgba(5,7,15,.97) 100%)"></div>
    <div style="position:absolute;right:100px;top:250px;width:820px;text-align:right">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:66px;margin:40px 0 28px">Bấm vào một ngôi sao,<br>mở một ghi chú.</h1>
      <p class="sub" style="font-size:27px">Phóng gần để thấy tên. Tô sáng một nhánh để thấy cả thư mục. Không có gì rời khỏi máy.</p>
    </div>`],
  ['sq-01-thien-ha-1080x1080', 1080, 1080, `
    <div style="position:absolute;inset:0;background:url('${url('ad-raw-galaxy-square.png')}') no-repeat;background-position:0 -40px;background-size:1080px 1080px"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,7,15,.97) 0%,rgba(5,7,15,.75) 22%,rgba(5,7,15,0) 40%,rgba(5,7,15,0) 80%,rgba(5,7,15,.9) 100%)"></div>
    <div style="position:absolute;left:0;right:0;top:64px;text-align:center">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:58px;margin:22px 0 0">Kho ghi chú của bạn<br>là một thiên hà.</h1>
    </div>
    <div class="foot" style="position:absolute;left:0;right:0;bottom:44px;text-align:center">Mỗi ngôi sao là một ghi chú · 200.000 ghi chú vẫn mượt</div>`],
  ['sq-02-command-center-1080x1080', 1080, 1080, `<div class="bg"></div>
    <div style="position:absolute;left:0;right:0;top:60px;text-align:center">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:52px;margin:20px 0 0">Một trang. Thấy hết mọi việc.</h1>
    </div>
    <div style="position:absolute;left:70px;right:70px;top:230px">${crop('ad-raw-cc-square.png')}</div>`],
  ['sq-03-bam-mot-ngoi-sao-1080x1080', 1080, 1080, `
    <div style="position:absolute;inset:0;background:url('${url('ad-raw-galaxy-zoom-square.png')}') no-repeat;background-position:0 -40px;background-size:1080px 1080px"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,rgba(5,7,15,.97) 0%,rgba(5,7,15,.8) 28%,rgba(5,7,15,0) 50%)"></div>
    <div style="position:absolute;left:70px;right:70px;bottom:70px">
      <div class="brand"><b></b>LUMEN NOTES</div>
      <h1 style="font-size:54px;margin:24px 0 14px">Bấm vào một ngôi sao,<br>mở một ghi chú.</h1>
      <p class="sub" style="font-size:24px">Chạy trên Windows, không cần card đồ hoạ, dữ liệu ở lại trên máy.</p>
    </div>`],
];

async function capture(html, w, h, file) {
  const win = new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, webPreferences: { offscreen: true } });
  const tmp = path.join('E:/lumen-render-tmp', 'ad.html');
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
  fs.writeFileSync(file, img.resize({ width: w, height: h }).toPNG());
  fs.rmSync(tmp);
  win.destroy();
  console.log('wrote', file);
}

app.on('window-all-closed', () => {}); // keep going between captures
app.whenReady().then(async () => {
  fs.mkdirSync(outAds, { recursive: true }); fs.mkdirSync('E:/lumen-render-tmp', { recursive: true });
  for (const [name, w, h, body] of ADS) {
    await capture(`<!doctype html><meta charset="utf-8"><style>${BASE}html,body{width:${w}px;height:${h}px;position:relative}</style><body>${body}</body>`, w, h, path.join(outAds, name + '.png'));
  }
  if (guideMd && guidePdf) {
    const { marked } = require(path.join(process.env.LUMEN_SRC, 'node_modules', 'marked'));
    const md = fs.readFileSync(guideMd, 'utf8').replace(/^---[\s\S]*?---\n/, '');
    const dir = path.dirname(guideMd);
    const html = `<!doctype html><meta charset="utf-8"><base href="file:///${dir.replace(/\\/g, '/')}/"><style>
      body{font-family:"Segoe UI",sans-serif;color:#1d2230;font-size:13px;line-height:1.55;margin:0 12px}
      h1{font-size:28px;margin:0 0 6px}h2{font-size:19px;margin:26px 0 8px;padding-top:8px;border-top:1px solid #dde2ee;page-break-after:avoid}
      h3{font-size:15px;margin:16px 0 6px}img{max-width:100%;border-radius:6px;border:1px solid #d5dbe8;margin:6px 0 4px;page-break-inside:avoid}
      table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #d5dbe8;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f1f3f9}
      code{background:#f1f3f9;padding:1px 4px;border-radius:3px;font-size:12px}pre{background:#f1f3f9;padding:8px 10px;border-radius:6px;white-space:pre-wrap}
      blockquote{margin:8px 0;padding:6px 12px;border-left:4px solid #7b5bd6;background:#f5f2fd;color:#333}em{color:#555}</style>
      <body>${marked.parse(md)}</body>`;
    const tmp = path.join('E:/lumen-render-tmp', 'guide.html');
    fs.writeFileSync(tmp, html);
    const win = new BrowserWindow({ show: false, width: 1000, height: 1400 });
    await win.loadFile(tmp);
    await new Promise((r) => setTimeout(r, 1500));
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.4, right: 0.4 }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888">Lumen Notes — Hướng dẫn sử dụng · trang <span class="pageNumber"></span>/<span class="totalPages"></span></div>' });
    fs.writeFileSync(guidePdf, pdf);
    fs.rmSync(tmp);
    console.log('wrote', guidePdf);
  }
  app.quit();
});
