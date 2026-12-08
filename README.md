# Quote Studio · 共享网页报价工具

货代代理报价工具。产品规则见 [产品设计](PRODUCT_DESIGN.md)，实现方案见 [技术方案](docs/TECHNICAL_DESIGN.md)。本地运行时只允许本机访问；也可部署为带共享密码的团队网页，所有同事使用同一份 SQLite 数据。

## 使用

日常使用时，直接在 Finder 中双击 `start.command`，会自动打开浏览器。也可以在此目录运行：

```sh
./start.command
```

安装 Node.js 后也可以运行 `npm run start`；这条命令同样不需要 pnpm。

网页地址是 **http://127.0.0.1:8787**。脚本优先使用本机安装的 Node.js，构建网页并启动服务；若本项目的旧服务仍在运行，会先停止它再启动新版本。无需安装 pnpm。保持新终端窗口开启，按 `Ctrl+C` 停止。重新启动后，报价仍在本机数据库中。

如果正在调整程序，先关闭普通启动窗口，然后双击 `dev.command`。它会打开 **http://127.0.0.1:5173**：网页代码修改后自动刷新，服务端代码修改后自动重启，无需重复输入命令。开发窗口需要保持开启。完成调整后可以继续使用 `start.command`。

若在另一台电脑或清理依赖后运行，需要先安装 Node.js 24 和 pnpm 11，执行 `pnpm install`。

## 数据与备份

macOS 数据库位于 `~/Library/Application Support/Quote Studio Web/quotes.sqlite`；其他系统使用相应的应用数据目录。首次使用时列表为空，不会自动导入旧 Demo 的模拟数据。旧桌面版导出的 JSON 备份可通过“导入备份”恢复；导入前服务会另存当前数据库副本。建议定期点击“导出备份”，将 JSON 文件保存在其他位置。

新建报价时自动尝试获取加拿大央行汇率，失败后可手动填写。详情页点击“导出 PDF”时，支持文件保存接口的浏览器会打开保存窗口，可选择本机文件夹和文件名；其他浏览器会按浏览器的下载设置保存，如需每次选择文件夹，请启用浏览器的“每次下载前询问保存位置”。取消保存不会下载文件。报价记录和编号不会因此改变。文档包含成本、售价、汇率及预计利润。PDF 使用仓库自带的 Noto Sans SC 字体，可在 macOS 与 Linux 上生成中文；字体授权见 `server/fonts/OFL.txt`。

成本和报价的每项费用填写数量与单价，总金额自动按“数量 × 单价”计算并保留两位小数。旧报价会自动按“数量 1 × 原金额”显示；旧版 JSON 备份仍可导入。

## 部署为团队网页（Render）

此项目不能作为 GitHub Pages 静态站点运行，因为它需要 Node API 和 SQLite。仓库根目录的 `render.yaml` 配置一个 Render Web Service 和持久化磁盘。持久化磁盘需要付费实例；未挂载磁盘会在重新部署后丢失报价。

1. 将已测试并提交的代码推送到 GitHub：`git push origin main`。
2. 登录 [Render Dashboard](https://dashboard.render.com/)，选择 **New → Blueprint**，连接 `Silzzz0717/TC-QUOTE`，选择仓库中的 `render.yaml`。
3. 创建时只需填写 `QUOTE_STUDIO_PASSWORD`，使用至少 16 个字符的随机密码。应用自动使用 Render 提供的 `RENDER_EXTERNAL_URL` 作为公开网址，无须手动猜测或填写服务地址。已有服务中旧的 `QUOTE_STUDIO_PUBLIC_ORIGIN` 可以删除；Render 部署会优先使用真实网址。
4. 确认使用带持久化磁盘的付费实例，并部署。Render 构建完成后，打开服务网址。浏览器弹出登录框时，用户名填 `tcintlog`，密码填上一步设置的值。把网址和密码通过私密渠道发给同事。
5. 在两台设备上分别新建和查看一份测试报价，确认共享正常；再导出 JSON 备份并保存到安全位置。以后推送到 `main` 会触发重新部署，磁盘上的 SQLite 数据仍会保留。

这个方案使用一个团队共享密码，没有个人账号、权限分级或操作审计。公网模式只接受 HTTPS 网址，并检查请求来源。若需要按员工区分权限，应在投入正式使用前增加独立账号或公司单点登录。

## 验证

```sh
pnpm test
pnpm typecheck
pnpm build
```
