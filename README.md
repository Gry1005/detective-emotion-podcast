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
