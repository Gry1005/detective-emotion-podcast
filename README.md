# 侦探与情感播客

播客的静态网站，不需要构建，可直接用 GitHub Pages 发布。

## 本地预览

```
python -m http.server 8000
```

或运行 `npx serve`。直接双击打开 HTML 会读不到节目数据。

## 添加节目

1. 把 mp3 放进 `audio/`（单个文件不超过 100 MB），封面放进 `images/`。
2. 在 `data/episodes.json` 的 `episodes` 里加一条，`id` 不能重复，日期写成 `YYYY-MM-DD`。
   ```json
   {
     "id": "01",
     "title": "标题",
     "date": "2026-12-27",
     "summary": "一句话简介",
     "audio": "audio/ep01.mp3",
     "cover": "images/cover.svg",
     "notes": ["每一项是一个段落"]
   }
   ```

3. `audio` 填文件路径（如 `audio/ep01.mp3`）或外部音频链接；留空则显示"音频尚未上线"。
4. 提交并推送到 GitHub。

播客名称和简介在同一文件的 `show` 里修改。

## 听众调查

题目在 `data/survey.json` 中修改，`type` 可以是 `single`（单选）、`multiple`（多选）、`short`（单行文字）、`text`（多行文字）或 `group`（可重复填写的一组栏目，最多 `max` 组）。文字栏目可用 `required`、`min`、`max` 设置必填和字数，`group` 可用 `uniqueBy` 指定不能重复的栏目。答卷写入 Google 表格，不会保存在本仓库。

首次设置：

1. 新建一个 Google 表格，打开"扩展程序 → Apps Script"。
2. 用 `apps-script/survey.gs` 的全部内容替换编辑器里的代码，保存。
3. 点"部署 → 新建部署"，类型选"Web 应用"，"执行身份"选自己，"谁可以访问"选"任何人"，然后部署并授权。
4. 把以 `/exec` 结尾的网址填入 `data/survey.json` 的 `endpoint`。留空时提交按钮不可用。

题目文字就是表格的列名，修改题目文字会新增一列，旧数据不受影响。

以后修改了脚本，要在"部署 → 管理部署"中编辑现有部署并选择"新版本"，网址才会保持不变。

换成新调查前，先把表格里的"答卷"工作表改名存档，下一份答卷会自动建立新的工作表。

当前调查每人一行。想看每个本一行，可新建工作表，在 A1 填入（列依次为昵称、剧本名、角色、理由）：

```
=LET(d, VSTACK('答卷'!B2:E, HSTACK('答卷'!B2:B, '答卷'!F2:H), HSTACK('答卷'!B2:B, '答卷'!I2:K), HSTACK('答卷'!B2:B, '答卷'!L2:N), HSTACK('答卷'!B2:B, '答卷'!O2:Q)), FILTER(d, INDEX(d,,2)<>""))
```

## 测试

```
npm install
npm test
```

测试会检查数据文件、三个页面和接收答卷的脚本，不会访问网络，也不会写入真实表格。每次推送后 GitHub Actions 也会自动运行。测试失败不会阻止网站发布，所以推送前请先在本地运行一次。
