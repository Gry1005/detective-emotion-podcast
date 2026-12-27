/**
 * 接收网站调查的答卷，每份写成当前 Google 表格的一行。
 * 使用方法见仓库 README 的"听众调查"。
 * @OnlyCurrentDoc
 */
const SHEET_NAME = '答卷';
const MAX_BODY = 20000;   // 单份答卷的最大字符数
const MAX_COLUMNS = 60;   // 防止垃圾提交不断增加新列

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = e.postData.contents;
    if (body.length > MAX_BODY) return reply({ ok: false, error: 'too large' });
    const data = JSON.parse(body);
    if (data.website) return reply({ ok: true }); // 隐藏字段被填写，说明是机器人

    const answers = data.answers;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers) ||
        !Object.values(answers).some((value) => String(value).trim())) {
      return reply({ ok: false, error: 'empty' });
    }

    lock.waitLock(10000);
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
    const headers = sheet.getLastColumn()
      ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String)
      : [];
    const count = headers.length;
    if (!count) headers.push('提交时间');
    for (const question of Object.keys(answers)) {
      if (!headers.includes(question)) headers.push(question);
    }
    if (headers.length > MAX_COLUMNS) return reply({ ok: false, error: 'too many columns' });
    if (headers.length > count) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers.map(asText)]);
      sheet.setFrozenRows(1);
    }
    sheet.appendRow(headers.map((header, i) =>
      i === 0 ? new Date() : asText(Object.hasOwn(answers, header) ? answers[header] : '')));
    SpreadsheetApp.flush();
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'server error' });
  } finally {
    lock.releaseLock();
  }
}

// 在浏览器中直接打开部署网址时，用来确认部署成功。
function doGet() {
  return ContentService.createTextOutput('调查接收服务运行正常');
}

// 避免以 = + - @ 开头的回答被表格当成公式执行。
function asText(value) {
  const text = String(value);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
