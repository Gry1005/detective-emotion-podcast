# 测试

**决定**：mocha 10 + jsdom 22。本机 Node 16.14 没有内置的 `node:test`，更新版本的 jsdom 也需要更高版本的 Node，升级依赖前先升级 Node。

- `test/data.test.js`：节目和调查数据
- `test/apps-script.test.js`：用模拟表格运行真正的 `survey.gs`
- `test/pages.test.js`：在模拟浏览器中运行三个页面

**要求**（用户 2026-12-27）：测试覆盖要求写在 [../CLAUDE.md](../CLAUDE.md)，每次改功能都要同时改测试。用户没有指定覆盖率百分比。

**没有覆盖**：真实的 Google 部署、音频播放、页面外观。改了 `survey.gs` 后测试通过，不代表 Google 上的版本已更新，需要手动重新部署。

GitHub Actions 失败不会阻止 Pages 发布。
