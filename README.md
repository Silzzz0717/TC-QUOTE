# Quote Studio · 货代代理报价工具

按 [产品设计](PRODUCT_DESIGN.md) 与 [技术方案](docs/TECHNICAL_DESIGN.md) 实现的单机桌面应用。报价及费用保存在本机 SQLite 数据库；创建和编辑时按每份报价保存的 USD/CAD 汇率计算预计利润。

## 运行

需要 Node.js 24、pnpm 11 和 macOS。首次安装依赖后：

```sh
pnpm install
pnpm build
pnpm desktop
```

制作安装包：

```sh
pnpm make
```

应用包和安装包在 `out/`。开发界面可先运行 `pnpm dev`，再在另一终端运行 `VITE_DEV_SERVER_URL=http://localhost:5173 pnpm desktop`。

## 功能

- 新建、编辑、检索报价；编号在创建时生成，重复编号自动加序号，编辑后保持不变。
- 成本及售价并排录入；USD/CAD 十进制换算，逐份显示预计利润和利润率。
- 从加拿大央行 Valet 获取最新可用汇率，失败时可手动填写。历史报价保留汇率、日期及来源。
- 标记成交结果；导出含成本和利润的内部 PDF。
- 导出或导入完整 JSON 备份；恢复前另存当前数据库的安全备份。

数据库位于系统的应用数据目录。旧浏览器 Demo 仍可按 `python3 -m http.server 8000` 打开；其中的 `localStorage` 数据不会自动导入正式版。

## 验证

```sh
pnpm test
pnpm typecheck
pnpm build
```

参考：[加拿大央行 Valet API](https://www.bankofcanada.ca/valet/docs/)。
