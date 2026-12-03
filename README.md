# Quote Studio · 本机网页报价工具

面向单机单人的货代代理报价工具。产品规则见 [产品设计](PRODUCT_DESIGN.md)，实现方案见 [技术方案](docs/TECHNICAL_DESIGN.md)。报价保存在本机 SQLite 数据库，网页只通过 `127.0.0.1` 访问本机服务。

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

新建报价时自动尝试获取加拿大央行汇率，失败后可手动填写。详情页点击“导出 PDF”会弹出 macOS“另存为”窗口，可选择文件夹并修改 PDF 文件名；报价记录和编号不会因此改变。文档包含成本、售价、汇率及预计利润。

## 验证

```sh
pnpm test
pnpm typecheck
pnpm build
```
