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
3. `audio` 填文件路径（如 `audio/ep01.mp3`）或外部音频链接；留空则显示"音频尚未上线"。
4. 提交并推送到 GitHub。

播客名称和简介在同一文件的 `show` 里修改。

## 听众调查

题目在 `data/survey.json` 中修改，`type` 可以是 `single`（单选）、`multiple`（多选）或 `text`（文字）。答卷写入 Google 表格，不会保存在本仓库。

首次设置：

1. 新建一个 Google 表格，打开"扩展程序 → Apps Script"。
2. 用 `apps-script/survey.gs` 的全部内容替换编辑器里的代码，保存。
3. 点"部署 → 新建部署"，类型选"Web 应用"，"执行身份"选自己，"谁可以访问"选"任何人"，然后部署并授权。
4. 把以 `/exec` 结尾的网址填入 `data/survey.json` 的 `endpoint`。留空时提交按钮不可用。

题目文字就是表格的列名，修改题目文字会新增一列，旧数据不受影响。

以后修改了脚本，要在"部署 → 管理部署"中编辑现有部署并选择"新版本"，网址才会保持不变。

## 测试

```
npm install
npm test
```

测试会检查数据文件、三个页面和接收答卷的脚本，不会访问网络，也不会写入真实表格。每次推送后 GitHub Actions 也会自动运行。测试失败不会阻止网站发布，所以推送前请先在本地运行一次。
