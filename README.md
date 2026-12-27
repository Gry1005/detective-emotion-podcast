# 天马杂谈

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
     "video": "BV1xx411c7mD",
     "cover": "images/cover.svg",
     "notes": ["每一项是一个段落"]
   }
   ```

3. `audio` 填文件路径（如 `audio/ep01.mp3`）或外部音频链接；`video` 填 B 站视频的 BV 号，页面会嵌入 B 站播放器。两项都可以不填，都没有时显示"音频尚未上线"。
4. 提交并推送到 GitHub。

播客名称和简介在同一文件的 `show` 里修改。

## 听众调查

题目在 `data/surveys.json` 中修改，`type` 可以是 `single`（单选）、`multiple`（多选）、`short`（单行文字）、`text`（多行文字）或 `group`（可重复填写的一组栏目，最多 `max` 组）。文字栏目可用 `required`、`min`、`max` 设置必填和字数，`group` 可用 `uniqueBy` 指定不能重复的栏目，用 `optional` 允许整组留空，用 `column` 把整个题组合并成一列（每行一组）。答卷写入 Google 表格，不会保存在本仓库。

首次设置：

1. 新建一个 Google 表格，打开"扩展程序 → Apps Script"。
2. 用 `apps-script/survey.gs` 的全部内容替换编辑器里的代码，保存。
3. 点"部署 → 新建部署"，类型选"Web 应用"，"执行身份"选自己，"谁可以访问"选"任何人"，然后部署并授权。
4. 把以 `/exec` 结尾的网址填入 `data/surveys.json` 的 `endpoint`。留空时提交按钮不可用。

题目文字就是表格的列名，修改题目文字会新增一列，旧数据不受影响。

以后修改了脚本，要在"部署 → 管理部署"中编辑现有部署并选择"新版本"，网址才会保持不变。

每个调查有自己的 `id`，网址是 `survey.html?id=编号`。所有调查写进同一个工作表"答卷"，用"调查"一列区分；`columnPrefix` 加在列名前面，避免不同调查的列混在一起。标题里的 `\u200b` 是允许换行的位置，不会显示出来。

### 暗号

有 `passHash` 的调查要输入暗号才能进入，留空表示还没开放。更换暗号时运行下面的命令，把输出的 `passHash` 和 `passLength`（字数，网页按它显示格子）填进去，不要把暗号原文写进仓库。`passHint` 是显示给访客的提示，可以不写：

```
node tools/pass-hash.js tuili "暗号"
```

暗号由网页核对，只能挡住普通访客，懂技术的人可以绕过。所以访客输入的暗号（去掉标点和空格，字母变成小写）会随答卷写进表格的"暗号"一列。计票前先检查这一列，删掉两个 Best10 调查里为空或不对的行。坐牢调查没有暗号，这一列本来就是空的。

### 统计

新建工作表，在 A1 填入公式。Best10 排行（第 1 名 5 分，第 5 名 1 分；情感本把 `推理本剧本名` 换成 `情感本剧本名`）：

```
=ARRAYFORMULA(LET(c, LAMBDA(k, FILTER('答卷'!2:1000, '答卷'!1:1="推理本剧本名 "&k)), n, VSTACK(c(1), c(2), c(3), c(4), c(5)), p, 5-INT((SEQUENCE(ROWS(n))-1)/(ROWS(n)/5)), QUERY(HSTACK(TO_TEXT(n), p), "select Col1, sum(Col2), count(Col2) where Col1 <> '' group by Col1 order by sum(Col2) desc label Col1 '剧本', sum(Col2) '总分', count(Col2) '票数'", 0)))
```

坐牢调查展开成每个本一行（昵称、剧本名、角色、理由）：

```
=LET(c, LAMBDA(t, FILTER('答卷'!2:1000, '答卷'!1:1=t)), g, LAMBDA(k, HSTACK(c("昵称"), c("剧本名 "&k), c("角色 "&k), c("理由 "&k))), d, VSTACK(g(1), g(2), g(3), g(4), g(5)), FILTER(d, INDEX(d,,2)<>""))
```

同一个本写法不同会被分开计算，统计前先在表格里统一剧本名。

## 测试

```
npm install
npm test
```

测试会检查数据文件、三个页面和接收答卷的脚本，不会访问网络，也不会写入真实表格。每次推送后 GitHub Actions 也会自动运行。测试失败不会阻止网站发布，所以推送前请先在本地运行一次。
